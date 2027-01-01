/**
 * 飲酒ログ Webアプリ用 Google Apps Script バックエンド
 *
 * スクリプトプロパティ（プロジェクトの設定 > スクリプト プロパティ）:
 *   - API_TOKEN   (必須): クライアント認証用シークレットトークン
 *   - FOLDER_ID   (任意): 保存先GoogleドライブのフォルダID。未指定時はマイドライブ直下
 *   - MAX_BACKUPS (任意): バックアップJSONの最大保持件数（既定値: 30）
 *
 * 内部管理プロパティ:
 *   - LAST_DAILY_BACKUP_DATE: 最終日次バックアップ日 (Asia/Tokyo, yyyy-MM-dd)
 *
 * CORSについて:
 *   GASのContentServiceはカスタムレスポンスヘッダを付与できないため、
 *   ブラウザからはプリフライトを発生させない単純リクエスト
 *   (POST + Content-Type: text/plain;charset=utf-8) での送信を推奨します。
 *   doOptionsは将来・プロキシ経由などの互換性のために応答を返します。
 */

const DATA_FILE_NAME = 'drink_log_v1.json';
const BACKUP_PREFIX = 'drink_log_backup_';
const BACKUP_SUFFIX = '.json';
const LOCK_TIMEOUT_MS = 15000;
const DEFAULT_MAX_BACKUPS = 30;
const TIME_ZONE = 'Asia/Tokyo';

/**
 * GET リクエストハンドラ
 *   - ?action=ping&token=...
 *   - ?action=load&token=...
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    const authError = verifyRequestToken_(params.token);
    if (authError) {
      return jsonResponse_(authError);
    }

    const action = String(params.action || 'load').trim();
    if (action === 'ping') {
      return jsonResponse_({
        ok: true,
        status: 200,
        message: 'pong',
        serverTime: new Date().toISOString()
      });
    }

    if (action === 'load') {
      return jsonResponse_(withScriptLock_(handleLoad_));
    }

    return jsonResponse_({
      ok: false,
      status: 400,
      error: 'Unsupported action: ' + action
    });
  } catch (err) {
    return jsonResponse_(buildErrorResponse_(err));
  }
}

/**
 * POST リクエストハンドラ
 * ボディ (JSON):
 *   { action: "save", token: "...", data: { ... }, backup?: true, force?: true }
 *   { action: "load", token: "..." }
 *   { action: "ping", token: "..." }
 */
function doPost(e) {
  try {
    const raw = (e && e.postData && typeof e.postData.contents === 'string')
      ? e.postData.contents
      : '';

    if (!raw) {
      return jsonResponse_({
        ok: false,
        status: 400,
        error: 'Request body is empty.'
      });
    }

    let payload;
    try {
      payload = JSON.parse(raw);
    } catch (_parseErr) {
      return jsonResponse_({
        ok: false,
        status: 400,
        error: 'Invalid JSON in request body.'
      });
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return jsonResponse_({
        ok: false,
        status: 400,
        error: 'Request payload must be a JSON object.'
      });
    }

    const authError = verifyRequestToken_(payload.token);
    if (authError) {
      return jsonResponse_(authError);
    }

    const action = String(payload.action || '').trim();
    if (action === 'ping') {
      return jsonResponse_({
        ok: true,
        status: 200,
        message: 'pong',
        serverTime: new Date().toISOString()
      });
    }

    if (action === 'load') {
      return jsonResponse_(withScriptLock_(handleLoad_));
    }

    if (action === 'save') {
      return jsonResponse_(withScriptLock_(function () {
        return handleSave_(payload);
      }));
    }

    return jsonResponse_({
      ok: false,
      status: 400,
      error: 'Unsupported action: ' + (action || '(empty)')
    });
  } catch (err) {
    return jsonResponse_(buildErrorResponse_(err));
  }
}

/**
 * OPTIONS リクエストハンドラ（互換用）
 * ※GAS Webアプリの仕様上、Access-Control-Allow-* ヘッダは手動設定不可。
 *   フロントエンド側は text/plain;charset=utf-8 の単純リクエストを使用すること。
 */
function doOptions(_e) {
  return jsonResponse_({
    ok: true,
    status: 200,
    message: 'OK'
  });
}

/**
 * トークン検証（定数時間比較風）
 * @returns {Object|null} エラー時はレスポンスオブジェクト、成功時は null
 */
function verifyRequestToken_(providedToken) {
  const props = PropertiesService.getScriptProperties();
  const expectedToken = props.getProperty('API_TOKEN');

  if (!expectedToken || !String(expectedToken).trim()) {
    return {
      ok: false,
      status: 500,
      error: 'API_TOKEN is not configured in Script Properties.'
    };
  }

  const expected = String(expectedToken);
  const actual = typeof providedToken === 'string' ? providedToken : '';
  if (!constantTimeEquals_(expected, actual)) {
    return {
      ok: false,
      status: 401,
      error: 'Unauthorized: invalid API token.'
    };
  }

  return null;
}

/**
 * 文字列の定数時間風比較
 */
function constantTimeEquals_(a, b) {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i += 1) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

/**
 * ScriptLock による排他制御ラッパー
 */
function withScriptLock_(fn) {
  const lock = LockService.getScriptLock();
  const acquired = lock.tryLock(LOCK_TIMEOUT_MS);
  if (!acquired) {
    return {
      ok: false,
      status: 423,
      code: 'LOCK_TIMEOUT',
      error: 'Busy: could not acquire lock. Please retry.'
    };
  }

  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/**
 * 最新データ読み込み処理
 */
function handleLoad_() {
  const folder = getTargetFolder_();
  const file = findDataFile_(folder);

  if (!file) {
    return {
      ok: true,
      status: 200,
      exists: false,
      fileId: null,
      data: createInitialData_()
    };
  }

  const rawText = file.getBlob().getDataAsString('UTF-8');
  if (!rawText || !rawText.trim()) {
    return {
      ok: true,
      status: 200,
      exists: false,
      fileId: file.getId(),
      data: createInitialData_()
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (_err) {
    return {
      ok: false,
      status: 500,
      code: 'CORRUPTED_DATA',
      error: 'Stored JSON file could not be parsed.'
    };
  }

  return {
    ok: true,
    status: 200,
    exists: true,
    fileId: file.getId(),
    data: parsed
  };
}

/**
 * データ保存処理（updatedAt競合検証 + 手動/日次バックアップ + 世代整理）
 */
function handleSave_(payload) {
  const incoming = payload.data;
  const validationError = validateIncomingData_(incoming);
  if (validationError) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_DATA',
      error: validationError
    };
  }

  const folder = getTargetFolder_();
  const file = findDataFile_(folder);
  const props = PropertiesService.getScriptProperties();
  const force = payload.force === true;
  const requestBackup = payload.backup === true;

  let existingRaw = '';
  let existingData = null;

  if (file) {
    existingRaw = file.getBlob().getDataAsString('UTF-8');
    if (existingRaw && existingRaw.trim()) {
      try {
        existingData = JSON.parse(existingRaw);
      } catch (_parseErr) {
        // 破損している場合もバックアップは残して上書き可能にする
        existingData = null;
      }
    }
  }

  if (existingData && !force) {
    const existingTs = Date.parse(existingData.updatedAt || '');
    const incomingTs = Date.parse(incoming.updatedAt || '');
    if (Number.isFinite(existingTs) && Number.isFinite(incomingTs) && existingTs > incomingTs) {
      return {
        ok: false,
        status: 409,
        code: 'CONFLICT',
        error: 'Remote data is newer than local data.',
        remoteUpdatedAt: existingData.updatedAt,
        remoteData: existingData
      };
    }
  }

  let backupFileName = null;
  if (file && existingRaw && existingRaw.trim()) {
    const now = new Date();
    const todayJst = Utilities.formatDate(now, TIME_ZONE, 'yyyy-MM-dd');
    const lastDailyBackup = props.getProperty('LAST_DAILY_BACKUP_DATE') || '';
    const needDailyBackup = lastDailyBackup !== todayJst;

    if (requestBackup || needDailyBackup) {
      if (requestBackup) {
        const stamp = Utilities.formatDate(now, TIME_ZONE, 'yyyy-MM-dd_HHmmss');
        backupFileName = BACKUP_PREFIX + stamp + BACKUP_SUFFIX;
      } else {
        backupFileName = BACKUP_PREFIX + todayJst + BACKUP_SUFFIX;
      }

      // 同名ファイルがあれば重複作成を避けて上書き
      const existingBackup = findFileByName_(folder, backupFileName);
      if (existingBackup) {
        existingBackup.setContent(existingRaw);
      } else {
        folder.createFile(backupFileName, existingRaw, MimeType.PLAIN_TEXT);
      }

      if (needDailyBackup) {
        props.setProperty('LAST_DAILY_BACKUP_DATE', todayJst);
      }

      const maxBackups = getMaxBackups_(props);
      pruneOldBackups_(folder, maxBackups);
    }
  }

  const serialized = JSON.stringify(incoming, null, 2);
  let targetFile = file;
  if (targetFile) {
    targetFile.setContent(serialized);
  } else {
    targetFile = folder.createFile(DATA_FILE_NAME, serialized, MimeType.PLAIN_TEXT);
  }

  return {
    ok: true,
    status: 200,
    fileId: targetFile.getId(),
    updatedAt: incoming.updatedAt,
    backedUp: Boolean(backupFileName),
    backupFileName: backupFileName
  };
}

/**
 * 受信データの基本スキーマ検証
 */
function validateIncomingData_(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return 'data must be a JSON object.';
  }
  if (typeof data.updatedAt !== 'string' || !Number.isFinite(Date.parse(data.updatedAt))) {
    return 'data.updatedAt must be a valid ISO8601 date string.';
  }
  if (!Array.isArray(data.drinkTypes)) {
    return 'data.drinkTypes must be an array.';
  }
  if (!Array.isArray(data.volumeGroups)) {
    return 'data.volumeGroups must be an array.';
  }
  if (!Array.isArray(data.restDays)) {
    return 'data.restDays must be an array.';
  }
  if (!Array.isArray(data.logs)) {
    return 'data.logs must be an array.';
  }
  return null;
}

/**
 * 保存先フォルダ取得（FOLDER_ID未指定時はマイドライブ直下）
 */
function getTargetFolder_() {
  const folderId = (PropertiesService.getScriptProperties().getProperty('FOLDER_ID') || '').trim();
  if (folderId) {
    return DriveApp.getFolderById(folderId);
  }
  return DriveApp.getRootFolder();
}

/**
 * データファイル検索
 */
function findDataFile_(folder) {
  return findFileByName_(folder, DATA_FILE_NAME);
}

/**
 * 名前指定でフォルダ内ファイルを検索
 */
function findFileByName_(folder, name) {
  const files = folder.getFilesByName(name);
  if (files.hasNext()) {
    return files.next();
  }
  return null;
}

/**
 * バックアップ最大保持件数の取得
 */
function getMaxBackups_(props) {
  const raw = props.getProperty('MAX_BACKUPS');
  const parsed = Number(raw);
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 365) {
    return parsed;
  }
  return DEFAULT_MAX_BACKUPS;
}

/**
 * 古いバックアップファイルをゴミ箱へ移動して整理
 */
function pruneOldBackups_(folder, maxBackups) {
  const backups = [];
  const iter = folder.getFiles();
  while (iter.hasNext()) {
    const f = iter.next();
    const name = f.getName();
    if (name.indexOf(BACKUP_PREFIX) === 0 && name.slice(-BACKUP_SUFFIX.length) === BACKUP_SUFFIX) {
      backups.push({
        file: f,
        name: name
      });
    }
  }

  if (backups.length <= maxBackups) {
    return;
  }

  // ファイル名に ISO 日付が含まれるため降順ソートで新しい順になる
  backups.sort(function (a, b) {
    if (a.name < b.name) return 1;
    if (a.name > b.name) return -1;
    return 0;
  });

  for (let i = maxBackups; i < backups.length; i += 1) {
    backups[i].file.setTrashed(true);
  }
}

/**
 * 未作成時に返す初期スキーマ（SPEC.md セクション4準拠）
 */
function createInitialData_() {
  return {
    schemaVersion: 1,
    updatedAt: new Date(0).toISOString(),
    settings: {
      weeklyTargetG: 140,
      sortByFrequency: true
    },
    drinkTypes: [
      { id: 'dt_beer', name: 'ビール', defaultAbv: 5.0, volumeGroupId: 'vg_can', useCount: 0 },
      { id: 'dt_chuhai', name: 'チューハイ', defaultAbv: 5.0, volumeGroupId: 'vg_can', useCount: 0 },
      { id: 'dt_highball', name: 'ハイボール', defaultAbv: 7.0, volumeGroupId: 'vg_can', useCount: 0 },
      { id: 'dt_sake', name: '日本酒', defaultAbv: 15.0, volumeGroupId: 'vg_sake', useCount: 0 },
      { id: 'dt_awamori', name: '泡盛', defaultAbv: 30.0, volumeGroupId: 'vg_spirits', useCount: 0 },
      { id: 'dt_shochu', name: '焼酎', defaultAbv: 25.0, volumeGroupId: 'vg_spirits', useCount: 0 },
      { id: 'dt_wine', name: 'ワイン', defaultAbv: 12.0, volumeGroupId: 'vg_wine', useCount: 0 }
    ],
    volumeUnits: [
      { id: 'unit_ml', name: 'ml', mlPerUnit: 1 },
      { id: 'unit_go', name: '合', mlPerUnit: 180 },
      { id: 'unit_pint', name: 'pint', mlPerUnit: 473 },
      { id: 'unit_uk_pint', name: 'UK pint', mlPerUnit: 568 },
      { id: 'unit_oz', name: 'oz', mlPerUnit: 30 }
    ],
    volumeGroups: [
      {
        id: 'vg_can',
        name: 'ビール・チューハイ系',
        items: [
          { id: 'v_350', label: '350ml缶', ml: 350, useCount: 0 },
          { id: 'v_500', label: '500ml缶', ml: 500, useCount: 0 },
          { id: 'v_250', label: '250ml缶', ml: 250, useCount: 0 },
          { id: 'v_400_glass', label: 'ジョッキ(中)', ml: 400, useCount: 0 }
        ]
      },
      {
        id: 'vg_sake',
        name: '日本酒系',
        items: [
          { id: 'v_90', label: '半合(90ml)', ml: 90, useCount: 0 },
          { id: 'v_180', label: '1合(180ml)', ml: 180, useCount: 0 },
          { id: 'v_300', label: '300ml瓶', ml: 300, useCount: 0 },
          { id: 'v_720', label: '四合瓶(720ml)', ml: 720, useCount: 0 }
        ]
      },
      {
        id: 'vg_spirits',
        name: '焼酎・泡盛系',
        items: [
          { id: 'v_30', label: 'シングル(30ml)', ml: 30, useCount: 0 },
          { id: 'v_60', label: 'ダブル(60ml)', ml: 60, useCount: 0 },
          { id: 'v_90_sp', label: 'ロック(90ml)', ml: 90, useCount: 0 },
          { id: 'v_180_sp', label: '1合(180ml)', ml: 180, useCount: 0 }
        ]
      },
      {
        id: 'vg_wine',
        name: 'ワイン系',
        items: [
          { id: 'v_125', label: 'グラス(125ml)', ml: 125, useCount: 0 },
          { id: 'v_150', label: '大グラス(150ml)', ml: 150, useCount: 0 },
          { id: 'v_375', label: 'ハーフ瓶(375ml)', ml: 375, useCount: 0 },
          { id: 'v_750', label: 'フル瓶(750ml)', ml: 750, useCount: 0 }
        ]
      }
    ],
    restDays: [],
    logs: []
  };
}

/**
 * 例外をJSONエラーレスポンスへ変換（トークン値は出力しない）
 */
function buildErrorResponse_(err) {
  const message = (err && err.message) ? String(err.message) : 'Unexpected server error.';
  return {
    ok: false,
    status: 500,
    error: message
  };
}

/**
 * JSONレスポンス生成ヘルパー
 */
function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
