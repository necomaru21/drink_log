(function () {
  'use strict';

  const DATA_STORAGE_KEY = 'drink_log_data_v1';
  const SYNC_CONFIG_KEY = 'drink_log_sync_config_v1';
  const SCHEMA_VERSION = 1;
  const CUSTOM_DRINK_ID = '__custom_drink__';
  const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

  const DEFAULT_VOLUME_UNITS = [
    { id: 'unit_ml', name: 'ml', mlPerUnit: 1 },
    { id: 'unit_go', name: '合', mlPerUnit: 180 },
    { id: 'unit_pint', name: 'pint', mlPerUnit: 473 },
    { id: 'unit_uk_pint', name: 'UK pint', mlPerUnit: 568 },
    { id: 'unit_oz', name: 'oz', mlPerUnit: 30 }
  ];

  // =========================================================================
  // 1. 純粋計算・日付・文字列ユーティリティ
  // =========================================================================

  function round1(value) {
    return Math.round(Number(value) * 10) / 10;
  }

  function calcPureAlcoholG(ml, abv, quantity) {
    const numMl = Number(ml) || 0;
    const numAbv = Number(abv) || 0;
    const numQty = Number(quantity) || 0;
    return Math.round(numMl * (numAbv / 100) * 0.8 * numQty * 10) / 10;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatDate(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
  }

  function parseLocalDate(dateStr) {
    const parts = String(dateStr || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some(function (n) { return !Number.isFinite(n); })) {
      return new Date();
    }
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function getTodayStr() {
    return formatDate(new Date());
  }

  function addDaysStr(dateStr, deltaDays) {
    const d = parseLocalDate(dateStr);
    d.setDate(d.getDate() + deltaDays);
    return formatDate(d);
  }

  function formatJapaneseDate(dateStr) {
    const d = parseLocalDate(dateStr);
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日（' + WEEKDAYS[d.getDay()] + '）';
  }

  function formatShortJapaneseDate(dateStr) {
    const d = parseLocalDate(dateStr);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日（' + WEEKDAYS[d.getDay()] + '）';
  }

  function formatDateTimeShort(isoStr) {
    if (!isoStr) return 'なし';
    const ts = Date.parse(isoStr);
    if (!Number.isFinite(ts)) return 'なし';
    const d = new Date(ts);
    return d.getFullYear() + '/' + pad2(d.getMonth() + 1) + '/' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function generateId(prefix) {
    return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function formatGrams(g) {
    const r = round1(g);
    return Number.isInteger(r) ? String(r) : r.toFixed(1);
  }

  function formatNumberTrim(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '';
    return String(Math.round(n * 100) / 100);
  }

  function convertUnitToMl(amount, unit) {
    const factor = unit && Number(unit.mlPerUnit) > 0 ? Number(unit.mlPerUnit) : 1;
    return Math.max(1, Math.round(Number(amount) * factor));
  }

  function formatCustomVolumeLabel(amount, unit) {
    const unitName = unit && unit.name ? String(unit.name).trim() : 'ml';
    return formatNumberTrim(amount) + unitName;
  }

  function createDefaultData() {
    return {
      schemaVersion: SCHEMA_VERSION,
      updatedAt: new Date(0).toISOString(),
      settings: {
        weeklyTargetG: 140,
        sortByFrequency: true
      },
      volumeUnits: DEFAULT_VOLUME_UNITS.map(function (u) { return Object.assign({}, u); }),
      drinkTypes: [
        { id: 'dt_beer', name: 'ビール', defaultAbv: 5.0, volumeGroupId: 'vg_can', useCount: 0 },
        { id: 'dt_chuhai', name: 'チューハイ', defaultAbv: 5.0, volumeGroupId: 'vg_can', useCount: 0 },
        { id: 'dt_highball', name: 'ハイボール', defaultAbv: 7.0, volumeGroupId: 'vg_can', useCount: 0 },
        { id: 'dt_sake', name: '日本酒', defaultAbv: 15.0, volumeGroupId: 'vg_sake', useCount: 0 },
        { id: 'dt_awamori', name: '泡盛', defaultAbv: 30.0, volumeGroupId: 'vg_spirits', useCount: 0 },
        { id: 'dt_shochu', name: '焼酎', defaultAbv: 25.0, volumeGroupId: 'vg_spirits', useCount: 0 },
        { id: 'dt_wine', name: 'ワイン', defaultAbv: 12.0, volumeGroupId: 'vg_wine', useCount: 0 }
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

  function normalizeData(raw) {
    const defaults = createDefaultData();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return defaults;
    }

    const volumeGroups = Array.isArray(raw.volumeGroups) && raw.volumeGroups.length > 0
      ? raw.volumeGroups.map(function (g) {
        return {
          id: String(g.id || generateId('vg')),
          name: String(g.name || '未分類'),
          items: Array.isArray(g.items) ? g.items.map(function (item) {
            const ml = Math.max(1, Number(item.ml) || 1);
            return {
              id: String(item.id || generateId('v')),
              label: String(item.label || (ml + 'ml')),
              ml: ml,
              useCount: Number(item.useCount) || 0
            };
          }) : []
        };
      })
      : defaults.volumeGroups;

    const firstGroupId = volumeGroups[0].id;
    const validGroupIds = new Set(volumeGroups.map(function (g) { return g.id; }));

    const drinkTypes = Array.isArray(raw.drinkTypes) && raw.drinkTypes.length > 0
      ? raw.drinkTypes.map(function (dt) {
        const groupId = validGroupIds.has(dt.volumeGroupId) ? dt.volumeGroupId : firstGroupId;
        const abv = Number(dt.defaultAbv);
        return {
          id: String(dt.id || generateId('dt')),
          name: String(dt.name || '名称未設定'),
          defaultAbv: Number.isFinite(abv) && abv >= 0 ? round1(abv) : 5.0,
          volumeGroupId: groupId,
          useCount: Number(dt.useCount) || 0
        };
      })
      : defaults.drinkTypes;

    const restDays = Array.isArray(raw.restDays)
      ? Array.from(new Set(raw.restDays.filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d)); }))).sort()
      : [];

    const logs = Array.isArray(raw.logs)
      ? raw.logs
        .filter(function (l) { return l && typeof l === 'object' && /^\d{4}-\d{2}-\d{2}$/.test(String(l.date)); })
        .map(function (l) {
          const ml = Math.max(0, Number(l.ml) || 0);
          const abv = Math.max(0, Number(l.abv) || 0);
          const qty = Math.max(1, Math.round(Number(l.quantity) || 1));
          const computed = calcPureAlcoholG(ml, abv, qty);
          return {
            id: String(l.id || generateId('log')),
            date: String(l.date),
            drinkTypeId: String(l.drinkTypeId || ''),
            drinkName: String(l.drinkName || '不明'),
            volumeId: String(l.volumeId || 'custom'),
            volumeLabel: String(l.volumeLabel || (ml + 'ml')),
            ml: ml,
            abv: round1(abv),
            quantity: qty,
            pureAlcoholG: Number.isFinite(Number(l.pureAlcoholG)) ? round1(l.pureAlcoholG) : computed,
            brand: String(l.brand || ''),
            note: String(l.note || '')
          };
        })
      : [];

    const volumeUnits = Array.isArray(raw.volumeUnits) && raw.volumeUnits.length > 0
      ? raw.volumeUnits
        .filter(function (u) { return u && typeof u === 'object' && String(u.name || '').trim() && Number(u.mlPerUnit) > 0; })
        .map(function (u) {
          return {
            id: String(u.id || generateId('unit')),
            name: String(u.name).trim(),
            mlPerUnit: Math.round(Number(u.mlPerUnit) * 100) / 100
          };
        })
      : DEFAULT_VOLUME_UNITS.map(function (u) { return Object.assign({}, u); });

    if (!volumeUnits.some(function (u) { return u.id === 'unit_ml'; })) {
      volumeUnits.unshift({ id: 'unit_ml', name: 'ml', mlPerUnit: 1 });
    }

    const weeklyTarget = Number(raw.settings && raw.settings.weeklyTargetG);
    const normalized = {
      schemaVersion: SCHEMA_VERSION,
      updatedAt: (typeof raw.updatedAt === 'string' && Number.isFinite(Date.parse(raw.updatedAt)))
        ? raw.updatedAt
        : new Date(0).toISOString(),
      settings: {
        weeklyTargetG: Number.isFinite(weeklyTarget) && weeklyTarget > 0 ? Math.round(weeklyTarget) : 140,
        sortByFrequency: raw.settings && typeof raw.settings.sortByFrequency === 'boolean'
          ? raw.settings.sortByFrequency
          : true
      },
      volumeUnits: volumeUnits,
      drinkTypes: drinkTypes,
      volumeGroups: volumeGroups,
      restDays: restDays,
      logs: logs
    };

    recomputeUseCounts(normalized);
    return normalized;
  }

  function recomputeUseCounts(data) {
    const dtCounts = new Map();
    const volCounts = new Map();

    data.logs.forEach(function (log) {
      const weight = Math.max(1, Number(log.quantity) || 1);
      if (log.drinkTypeId) {
        dtCounts.set(log.drinkTypeId, (dtCounts.get(log.drinkTypeId) || 0) + weight);
      }
      if (log.volumeId && log.volumeId !== 'custom') {
        volCounts.set(log.volumeId, (volCounts.get(log.volumeId) || 0) + weight);
      }
    });

    data.drinkTypes.forEach(function (dt) {
      dt.useCount = dtCounts.get(dt.id) || 0;
    });

    data.volumeGroups.forEach(function (group) {
      group.items.forEach(function (item) {
        item.useCount = volCounts.get(item.id) || 0;
      });
    });
  }

  function validateImportedData(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return 'JSONのルートはオブジェクトである必要があります。';
    }
    if (!Array.isArray(raw.logs) || !Array.isArray(raw.restDays)) {
      return 'logs / restDays 配列が見つかりません。';
    }
    if (!Array.isArray(raw.drinkTypes) || !Array.isArray(raw.volumeGroups)) {
      return 'drinkTypes / volumeGroups 配列が見つかりません。';
    }
    return null;
  }

  function csvEscape(value) {
    const str = String(value == null ? '' : value);
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function buildCsv(data) {
    const header = ['date', 'type', 'drinkName', 'volumeLabel', 'ml', 'abv', 'quantity', 'pureAlcoholG', 'brand', 'note'];
    const rows = [];

    data.restDays.forEach(function (d) {
      rows.push({
        sortDate: d,
        sortType: 0,
        cols: [d, 'rest_day', '休肝日', '', 0, 0, 0, 0, '', '']
      });
    });

    data.logs.forEach(function (log) {
      rows.push({
        sortDate: log.date,
        sortType: 1,
        cols: [
          log.date,
          'drink',
          log.drinkName,
          log.volumeLabel,
          log.ml,
          log.abv,
          log.quantity,
          log.pureAlcoholG,
          log.brand || '',
          log.note || ''
        ]
      });
    });

    rows.sort(function (a, b) {
      if (a.sortDate !== b.sortDate) return a.sortDate < b.sortDate ? -1 : 1;
      return a.sortType - b.sortType;
    });

    const lines = [header.map(csvEscape).join(',')];
    rows.forEach(function (r) {
      lines.push(r.cols.map(csvEscape).join(','));
    });

    return '\uFEFF' + lines.join('\r\n');
  }

  // =========================================================================
  // 2. アダプタ層（localStorage / GAS同期）
  // =========================================================================

  const LocalStorageAdapter = {
    loadData: function () {
      try {
        const raw = window.localStorage.getItem(DATA_STORAGE_KEY);
        if (!raw) return createDefaultData();
        return normalizeData(JSON.parse(raw));
      } catch (_err) {
        return createDefaultData();
      }
    },
    saveData: function (data) {
      window.localStorage.setItem(DATA_STORAGE_KEY, JSON.stringify(data));
    },
    loadSyncConfig: function () {
      const defaults = {
        gasUrl: '',
        token: '',
        autoSync: false,
        lastSyncedAt: ''
      };
      try {
        const raw = window.localStorage.getItem(SYNC_CONFIG_KEY);
        if (!raw) return defaults;
        const parsed = JSON.parse(raw);
        return {
          gasUrl: typeof parsed.gasUrl === 'string' ? parsed.gasUrl.trim() : '',
          token: typeof parsed.token === 'string' ? parsed.token.trim() : '',
          autoSync: parsed.autoSync === true,
          lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : ''
        };
      } catch (_err) {
        return defaults;
      }
    },
    saveSyncConfig: function (config) {
      window.localStorage.setItem(SYNC_CONFIG_KEY, JSON.stringify({
        gasUrl: String(config.gasUrl || '').trim(),
        token: String(config.token || '').trim(),
        autoSync: config.autoSync === true,
        lastSyncedAt: String(config.lastSyncedAt || '')
      }));
    },
    clearSyncConfig: function () {
      window.localStorage.removeItem(SYNC_CONFIG_KEY);
    }
  };

  function validateGasConfig(config) {
    if (!config || !config.gasUrl) {
      return 'GAS WebアプリURLを設定してください。';
    }
    if (!/^https:\/\/script\.google\.com\/macros\/s\/.+/.test(config.gasUrl) && !/^https?:\/\//.test(config.gasUrl)) {
      return 'GAS WebアプリURLの形式が正しくありません。';
    }
    if (!config.token) {
      return 'シークレットトークン（API_TOKEN）を設定してください。';
    }
    return null;
  }

  async function parseGasResponse(res) {
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch (_err) {
      const err = new Error('GASからJSON以外の応答が返りました。公開設定（全員）とURLを確認してください。');
      err.status = res.status || 500;
      throw err;
    }

    if (!json || typeof json !== 'object') {
      const err = new Error('GASの応答形式が不正です。');
      err.status = 500;
      throw err;
    }

    if (!json.ok) {
      const err = new Error(json.error || '同期に失敗しました。');
      err.status = json.status || 500;
      err.code = json.code || '';
      err.remoteData = json.remoteData || null;
      err.remoteUpdatedAt = json.remoteUpdatedAt || '';
      throw err;
    }

    return json;
  }

  const GasSyncAdapter = {
    ping: async function (config) {
      const cfgErr = validateGasConfig(config);
      if (cfgErr) throw new Error(cfgErr);
      const url = new URL(config.gasUrl);
      url.searchParams.set('action', 'ping');
      url.searchParams.set('token', config.token);
      const res = await fetch(url.toString(), {
        method: 'GET',
        redirect: 'follow',
        cache: 'no-store'
      });
      return parseGasResponse(res);
    },
    load: async function (config) {
      const cfgErr = validateGasConfig(config);
      if (cfgErr) throw new Error(cfgErr);
      const url = new URL(config.gasUrl);
      url.searchParams.set('action', 'load');
      url.searchParams.set('token', config.token);
      const res = await fetch(url.toString(), {
        method: 'GET',
        redirect: 'follow',
        cache: 'no-store'
      });
      return parseGasResponse(res);
    },
    save: async function (config, data, options) {
      const cfgErr = validateGasConfig(config);
      if (cfgErr) throw new Error(cfgErr);
      const opts = options || {};
      const body = {
        action: 'save',
        token: config.token,
        data: data
      };
      if (opts.backup) body.backup = true;
      if (opts.force) body.force = true;

      // CORSプリフライト回避のため text/plain の単純リクエストとしてJSONを送信する
      const res = await fetch(config.gasUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8'
        },
        body: JSON.stringify(body)
      });
      return parseGasResponse(res);
    }
  };

  // =========================================================================
  // 3. ストア・ドメインロジック
  // =========================================================================

  class AppStore {
    constructor(data) {
      this.data = normalizeData(data);
    }

    touchAndPersist() {
      this.data.updatedAt = new Date().toISOString();
      recomputeUseCounts(this.data);
      LocalStorageAdapter.saveData(this.data);
    }

    replaceData(newData, preserveUpdatedAt) {
      const normalized = normalizeData(newData);
      if (!preserveUpdatedAt) {
        normalized.updatedAt = new Date().toISOString();
      }
      this.data = normalized;
      LocalStorageAdapter.saveData(this.data);
    }

    getSortedDrinkTypes() {
      const list = this.data.drinkTypes.map(function (dt, index) {
        return { dt: dt, index: index };
      });
      if (this.data.settings.sortByFrequency) {
        list.sort(function (a, b) {
          if ((b.dt.useCount || 0) !== (a.dt.useCount || 0)) {
            return (b.dt.useCount || 0) - (a.dt.useCount || 0);
          }
          return a.index - b.index;
        });
      }
      return list.map(function (x) { return x.dt; });
    }

    getDrinkTypeById(id) {
      return this.data.drinkTypes.find(function (dt) { return dt.id === id; }) || null;
    }

    getVolumeGroupById(id) {
      return this.data.volumeGroups.find(function (g) { return g.id === id; }) || this.data.volumeGroups[0] || null;
    }

    getSortedVolumeItems(groupId) {
      const group = this.getVolumeGroupById(groupId);
      if (!group) return [];
      const list = group.items.map(function (item, index) {
        return { item: item, index: index };
      });
      if (this.data.settings.sortByFrequency) {
        list.sort(function (a, b) {
          if ((b.item.useCount || 0) !== (a.item.useCount || 0)) {
            return (b.item.useCount || 0) - (a.item.useCount || 0);
          }
          return a.index - b.index;
        });
      }
      return list.map(function (x) { return x.item; });
    }

    isRestDay(dateStr) {
      return this.data.restDays.indexOf(dateStr) !== -1;
    }

    getLogsByDate(dateStr) {
      return this.data.logs.filter(function (l) { return l.date === dateStr; });
    }

    getDayTotalG(dateStr) {
      const total = this.getLogsByDate(dateStr).reduce(function (sum, l) {
        return sum + (Number(l.pureAlcoholG) || 0);
      }, 0);
      return round1(total);
    }

    getMonthStats(year, monthIndex) {
      const prefix = year + '-' + pad2(monthIndex + 1) + '-';
      let monthG = 0;
      this.data.logs.forEach(function (log) {
        if (log.date.indexOf(prefix) === 0) {
          monthG += Number(log.pureAlcoholG) || 0;
        }
      });
      const monthRest = this.data.restDays.filter(function (d) {
        return d.indexOf(prefix) === 0;
      }).length;

      return {
        monthG: round1(monthG),
        monthRest: monthRest
      };
    }

    getRecent7DaysG(baseDateStr) {
      const end = baseDateStr || getTodayStr();
      const start = addDaysStr(end, -6);
      let total = 0;
      this.data.logs.forEach(function (log) {
        if (log.date >= start && log.date <= end) {
          total += Number(log.pureAlcoholG) || 0;
        }
      });
      return round1(total);
    }

    getRestStreak(baseDateStr) {
      const today = baseDateStr || getTodayStr();
      const restSet = new Set(this.data.restDays);
      let cursor = null;

      if (restSet.has(today)) {
        cursor = today;
      } else {
        const yesterday = addDaysStr(today, -1);
        if (restSet.has(yesterday)) {
          cursor = yesterday;
        }
      }

      if (!cursor) return 0;

      let count = 0;
      while (restSet.has(cursor)) {
        count += 1;
        cursor = addDaysStr(cursor, -1);
      }
      return count;
    }

    getAllBrands() {
      const freq = new Map();
      this.data.logs.forEach(function (l) {
        const b = String(l.brand || '').trim();
        if (b) freq.set(b, (freq.get(b) || 0) + 1);
      });
      return Array.from(freq.entries())
        .sort(function (a, b) {
          if (b[1] !== a[1]) return b[1] - a[1];
          return a[0].localeCompare(b[0], 'ja');
        })
        .map(function (entry) { return entry[0]; });
    }

    toggleRestDay(dateStr, options) {
      const opts = options || {};
      if (this.isRestDay(dateStr)) {
        this.data.restDays = this.data.restDays.filter(function (d) { return d !== dateStr; });
        this.touchAndPersist();
        return { isRest: false };
      }

      if (opts.clearLogs) {
        this.data.logs = this.data.logs.filter(function (l) { return l.date !== dateStr; });
      }
      this.data.restDays.push(dateStr);
      this.data.restDays = Array.from(new Set(this.data.restDays)).sort();
      this.touchAndPersist();
      return { isRest: true };
    }

    commitBatch(dateStr, entries) {
      if (!Array.isArray(entries) || entries.length === 0) return 0;
      const self = this;

      // 飲酒記録を登録した日は休肝日を自動解除する
      if (this.isRestDay(dateStr)) {
        this.data.restDays = this.data.restDays.filter(function (d) { return d !== dateStr; });
      }

      entries.forEach(function (entry) {
        const ml = Math.max(1, Number(entry.ml) || 1);
        const abv = Math.max(0, round1(entry.abv));
        const quantity = Math.max(1, Math.round(Number(entry.quantity) || 1));
        self.data.logs.push({
          id: entry.id ? String(entry.id) : generateId('log'),
          date: dateStr,
          drinkTypeId: String(entry.drinkTypeId || ''),
          drinkName: String(entry.drinkName || '不明'),
          volumeId: String(entry.volumeId || 'custom'),
          volumeLabel: String(entry.volumeLabel || (ml + 'ml')),
          ml: ml,
          abv: abv,
          quantity: quantity,
          pureAlcoholG: calcPureAlcoholG(ml, abv, quantity),
          brand: String(entry.brand || '').trim(),
          note: String(entry.note || '').trim()
        });
      });

      this.touchAndPersist();
      return entries.length;
    }

    replaceDayLogs(dateStr, entries) {
      const list = Array.isArray(entries) ? entries : [];
      const self = this;

      // 対象日の既存ログを置き換える
      this.data.logs = this.data.logs.filter(function (l) { return l.date !== dateStr; });

      if (list.length > 0) {
        // 飲酒記録を登録した日は休肝日を自動解除する
        if (this.isRestDay(dateStr)) {
          this.data.restDays = this.data.restDays.filter(function (d) { return d !== dateStr; });
        }

        list.forEach(function (entry) {
          const ml = Math.max(1, Number(entry.ml) || 1);
          const abv = Math.max(0, round1(entry.abv));
          const quantity = Math.max(1, Math.round(Number(entry.quantity) || 1));
          self.data.logs.push({
            id: entry.id ? String(entry.id) : generateId('log'),
            date: dateStr,
            drinkTypeId: String(entry.drinkTypeId || ''),
            drinkName: String(entry.drinkName || '不明'),
            volumeId: String(entry.volumeId || 'custom'),
            volumeLabel: String(entry.volumeLabel || (ml + 'ml')),
            ml: ml,
            abv: abv,
            quantity: quantity,
            pureAlcoholG: calcPureAlcoholG(ml, abv, quantity),
            brand: String(entry.brand || '').trim(),
            note: String(entry.note || '').trim()
          });
        });
      }

      this.touchAndPersist();
      return list.length;
    }

    deleteLog(logId) {
      const prevLen = this.data.logs.length;
      this.data.logs = this.data.logs.filter(function (l) { return l.id !== logId; });
      if (this.data.logs.length !== prevLen) {
        this.touchAndPersist();
        return true;
      }
      return false;
    }

    updateLogNote(logId, brand, note) {
      const target = this.data.logs.find(function (l) { return l.id === logId; });
      if (!target) return false;
      target.brand = String(brand || '').trim();
      target.note = String(note || '').trim();
      this.touchAndPersist();
      return true;
    }

    updateSettings(patch) {
      if (typeof patch.weeklyTargetG === 'number' && patch.weeklyTargetG > 0) {
        this.data.settings.weeklyTargetG = Math.round(patch.weeklyTargetG);
      }
      if (typeof patch.sortByFrequency === 'boolean') {
        this.data.settings.sortByFrequency = patch.sortByFrequency;
      }
      this.touchAndPersist();
    }

    addDrinkType(name, defaultAbv, volumeGroupId) {
      const dt = {
        id: generateId('dt'),
        name: String(name || '').trim(),
        defaultAbv: Math.max(0, round1(defaultAbv)),
        volumeGroupId: volumeGroupId,
        useCount: 0
      };
      this.data.drinkTypes.push(dt);
      this.touchAndPersist();
      return dt;
    }

    updateDrinkType(id, patch) {
      const dt = this.getDrinkTypeById(id);
      if (!dt) return false;
      if (typeof patch.name === 'string' && patch.name.trim()) dt.name = patch.name.trim();
      if (Number.isFinite(Number(patch.defaultAbv)) && Number(patch.defaultAbv) >= 0) {
        dt.defaultAbv = round1(patch.defaultAbv);
      }
      if (patch.volumeGroupId) dt.volumeGroupId = patch.volumeGroupId;
      this.touchAndPersist();
      return true;
    }

    deleteDrinkType(id) {
      if (this.data.drinkTypes.length <= 1) {
        return { ok: false, error: '酒種は最低1つ必要です。' };
      }
      this.data.drinkTypes = this.data.drinkTypes.filter(function (dt) { return dt.id !== id; });
      this.touchAndPersist();
      return { ok: true };
    }

    addVolumeGroup(name) {
      const group = {
        id: generateId('vg'),
        name: String(name || '').trim(),
        items: []
      };
      this.data.volumeGroups.push(group);
      this.touchAndPersist();
      return group;
    }

    renameVolumeGroup(groupId, name) {
      const group = this.data.volumeGroups.find(function (g) { return g.id === groupId; });
      if (!group || !String(name || '').trim()) return false;
      group.name = String(name).trim();
      this.touchAndPersist();
      return true;
    }

    deleteVolumeGroup(groupId) {
      const inUse = this.data.drinkTypes.some(function (dt) { return dt.volumeGroupId === groupId; });
      if (inUse) {
        return { ok: false, error: '酒種で使用中のグループは削除できません。先に酒種の紐付けを変更してください。' };
      }
      if (this.data.volumeGroups.length <= 1) {
        return { ok: false, error: '容量グループは最低1つ必要です。' };
      }
      this.data.volumeGroups = this.data.volumeGroups.filter(function (g) { return g.id !== groupId; });
      this.touchAndPersist();
      return { ok: true };
    }

    addVolumeItem(groupId, label, ml) {
      const group = this.data.volumeGroups.find(function (g) { return g.id === groupId; });
      if (!group) return null;
      const numMl = Math.max(1, Math.round(Number(ml) || 0));
      const item = {
        id: generateId('v'),
        label: String(label || '').trim() || (numMl + 'ml'),
        ml: numMl,
        useCount: 0
      };
      group.items.push(item);
      this.touchAndPersist();
      return item;
    }

    updateVolumeItem(groupId, itemId, label, ml) {
      const group = this.data.volumeGroups.find(function (g) { return g.id === groupId; });
      if (!group) return false;
      const item = group.items.find(function (it) { return it.id === itemId; });
      if (!item) return false;
      const numMl = Math.max(1, Math.round(Number(ml) || item.ml));
      item.label = String(label || '').trim() || (numMl + 'ml');
      item.ml = numMl;
      this.touchAndPersist();
      return true;
    }

    deleteVolumeItem(groupId, itemId) {
      const group = this.data.volumeGroups.find(function (g) { return g.id === groupId; });
      if (!group) return false;
      group.items = group.items.filter(function (it) { return it.id !== itemId; });
      this.touchAndPersist();
      return true;
    }

    getVolumeUnitById(unitId) {
      return this.data.volumeUnits.find(function (u) { return u.id === unitId; })
        || this.data.volumeUnits[0]
        || { id: 'unit_ml', name: 'ml', mlPerUnit: 1 };
    }

    addVolumeUnit(name, mlPerUnit) {
      const trimmed = String(name || '').trim();
      const num = Math.round(Number(mlPerUnit) * 100) / 100;
      if (!trimmed || !Number.isFinite(num) || num <= 0) return null;
      const unit = {
        id: generateId('unit'),
        name: trimmed,
        mlPerUnit: num
      };
      this.data.volumeUnits.push(unit);
      this.touchAndPersist();
      return unit;
    }

    updateVolumeUnit(id, name, mlPerUnit) {
      const unit = this.data.volumeUnits.find(function (u) { return u.id === id; });
      if (!unit) return false;
      const trimmed = String(name || '').trim();
      const num = Math.round(Number(mlPerUnit) * 100) / 100;
      if (!trimmed || !Number.isFinite(num) || num <= 0) return false;
      unit.name = trimmed;
      unit.mlPerUnit = id === 'unit_ml' ? 1 : num;
      this.touchAndPersist();
      return true;
    }

    deleteVolumeUnit(id) {
      if (id === 'unit_ml') {
        return { ok: false, error: '基本単位 ml は削除できません。' };
      }
      if (this.data.volumeUnits.length <= 1) {
        return { ok: false, error: '単位は最低1つ必要です。' };
      }
      this.data.volumeUnits = this.data.volumeUnits.filter(function (u) { return u.id !== id; });
      this.touchAndPersist();
      return { ok: true };
    }

    /**
     * 登録時の酒種自動確定（同名があれば既存を返し、無ければ新規追加。persistは呼び出し元で一括実行）
     */
    ensureDrinkType(name, defaultAbv, volumeGroupId) {
      const trimmed = String(name || '').trim();
      const existing = this.data.drinkTypes.find(function (dt) {
        return String(dt.name || '').trim() === trimmed;
      });
      if (existing) {
        return existing;
      }
      const dt = {
        id: generateId('dt'),
        name: trimmed,
        defaultAbv: Math.max(0, round1(defaultAbv)),
        volumeGroupId: volumeGroupId,
        useCount: 0
      };
      this.data.drinkTypes.push(dt);
      return dt;
    }

    /**
     * 登録時の容量自動確定（同ラベルかつ同mlがあれば既存を返し、無ければ新規追加。persistは呼び出し元で一括実行）
     */
    ensureVolumeItem(groupId, label, ml) {
      const group = this.data.volumeGroups.find(function (g) { return g.id === groupId; })
        || this.data.volumeGroups[0];
      if (!group) return null;
      const numMl = Math.max(1, Math.round(Number(ml) || 1));
      const trimmedLabel = String(label || '').trim() || (numMl + 'ml');
      const existing = group.items.find(function (it) {
        return String(it.label || '').trim() === trimmedLabel && Math.round(Number(it.ml)) === numMl;
      });
      if (existing) {
        return existing;
      }
      const item = {
        id: generateId('v'),
        label: trimmedLabel,
        ml: numMl,
        useCount: 0
      };
      group.items.push(item);
      return item;
    }
  }

  // =========================================================================
  // 4. UI コントローラ
  // =========================================================================

  const store = new AppStore(LocalStorageAdapter.loadData());
  let syncConfig = LocalStorageAdapter.loadSyncConfig();

  const todayInitial = new Date();
  const state = {
    activeTab: 'calendar',
    viewYear: todayInitial.getFullYear(),
    viewMonth: todayInitial.getMonth(),
    selectedDate: getTodayStr(),
    notesQuery: '',
    notesDrinkFilter: 'all',
    syncBusy: false,
    syncState: syncConfig.gasUrl && syncConfig.token ? 'idle' : 'unconfigured',
    syncError: '',
    entry: {
      isOpen: false,
      dateStr: getTodayStr(),
      selectedDrinkTypeId: null,
      abvPanelOpen: false,
      memoPanelOpen: false,
      drinksExpanded: false,
      volumesExpanded: false,
      customDrink: {
        name: '',
        defaultAbv: 5.0,
        volumeGroupId: null
      },
      customUnitId: 'unit_ml',
      draftsByKey: {}, // { ["drinkTypeId::5.0"]: { drinkTypeId, abv, qtyByVolId: {}, idByVolId: {}, brand: '', note: '' } }
      activeAbvByDrink: {}, // { [drinkTypeId]: 5.0 }
      customQty: 1,
      extraItems: [], // 手入力容量・別銘柄・削除済みマスタ由来のログ
      initialSnapshot: ''
    }
  };

  let toastTimer = null;
  let autoSyncTimer = null;

  function $(id) {
    return document.getElementById(id);
  }

  function showToast(message, type) {
    const el = $('toast');
    el.textContent = message;
    el.className = 'toast' + (type === 'error' ? ' is-error' : type === 'ok' ? ' is-ok' : '');
    el.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.hidden = true;
    }, 2800);
  }

  function updateBodyScrollLock() {
    const entryOpen = !$('sheet-entry').hidden;
    const modalOpen = !$('modal-overlay').hidden;
    document.body.classList.toggle('no-scroll', entryOpen || modalOpen);
  }

  function openModal(config) {
    const overlay = $('modal-overlay');
    $('modal-title').textContent = config.title || '確認';
    const bodyEl = $('modal-body');
    bodyEl.innerHTML = '';
    if (typeof config.body === 'string') {
      const p = document.createElement('p');
      p.textContent = config.body;
      bodyEl.appendChild(p);
    } else if (config.body instanceof Node) {
      bodyEl.appendChild(config.body);
    }

    const actionsEl = $('modal-actions');
    actionsEl.innerHTML = '';
    (config.actions || []).forEach(function (act) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = act.className || 'btn-secondary';
      btn.textContent = act.label;
      btn.addEventListener('click', function () {
        if (act.close !== false) closeModal();
        if (act.onClick) act.onClick();
      });
      actionsEl.appendChild(btn);
    });

    overlay.hidden = false;
    updateBodyScrollLock();
  }

  function closeModal() {
    $('modal-overlay').hidden = true;
    updateBodyScrollLock();
  }

  function confirmDialog(title, message, confirmLabel, confirmClass) {
    return new Promise(function (resolve) {
      openModal({
        title: title,
        body: message,
        actions: [
          { label: 'キャンセル', className: 'btn-secondary', onClick: function () { resolve(false); } },
          { label: confirmLabel || 'OK', className: confirmClass || 'btn-primary', onClick: function () { resolve(true); } }
        ]
      });
    });
  }

  // =========================================================================
  // 同期マネージャ
  // =========================================================================

  function renderSyncStatus() {
    const dot = $('sync-status-dot');
    const text = $('sync-status-text');
    const pill = $('settings-sync-state');
    const info = $('sync-last-info');

    const configured = Boolean(syncConfig.gasUrl && syncConfig.token);
    if (!configured) {
      state.syncState = 'unconfigured';
      dot.className = 'sync-dot';
      text.textContent = 'ローカル';
      pill.className = 'pill pill-muted';
      pill.textContent = '未設定';
      info.textContent = '最終同期: なし（URLとトークンを設定するとドライブと同期できます）';
      return;
    }

    if (state.syncBusy) {
      dot.className = 'sync-dot syncing';
      text.textContent = '同期中';
      pill.className = 'pill pill-muted';
      pill.textContent = '同期中';
    } else if (state.syncState === 'error') {
      dot.className = 'sync-dot error';
      text.textContent = '同期エラー';
      pill.className = 'pill pill-err';
      pill.textContent = 'エラー';
    } else if (state.syncState === 'ok' || syncConfig.lastSyncedAt) {
      dot.className = 'sync-dot ok';
      text.textContent = '同期済';
      pill.className = 'pill pill-ok';
      pill.textContent = '接続済';
    } else {
      dot.className = 'sync-dot';
      text.textContent = '未同期';
      pill.className = 'pill pill-muted';
      pill.textContent = '設定済';
    }

    const baseText = '最終同期: ' + formatDateTimeShort(syncConfig.lastSyncedAt);
    info.textContent = state.syncError ? baseText + ' / ' + state.syncError : baseText;
  }

  function markSynced() {
    syncConfig.lastSyncedAt = new Date().toISOString();
    LocalStorageAdapter.saveSyncConfig(syncConfig);
    state.syncState = 'ok';
    state.syncError = '';
    renderSyncStatus();
  }

  function scheduleAutoSync() {
    if (!syncConfig.autoSync || !syncConfig.gasUrl || !syncConfig.token) return;
    if (autoSyncTimer) clearTimeout(autoSyncTimer);
    autoSyncTimer = setTimeout(function () {
      pushToDrive({ silent: true, backup: false });
    }, 350);
  }

  async function pingDrive() {
    if (state.syncBusy) return;
    state.syncBusy = true;
    state.syncError = '';
    renderSyncStatus();
    try {
      const res = await GasSyncAdapter.ping(syncConfig);
      state.syncState = 'ok';
      showToast('接続OK（' + (res.message || 'pong') + '）', 'ok');
    } catch (err) {
      state.syncState = 'error';
      state.syncError = err.message;
      showToast(err.message, 'error');
    } finally {
      state.syncBusy = false;
      renderSyncStatus();
    }
  }

  async function pullFromDrive() {
    if (state.syncBusy) return;
    state.syncBusy = true;
    state.syncError = '';
    renderSyncStatus();
    try {
      const res = await GasSyncAdapter.load(syncConfig);
      if (!res.exists) {
        markSynced();
        showToast('ドライブ上にまだデータがありません。', 'ok');
        return;
      }

      const remote = normalizeData(res.data);
      const localTs = Date.parse(store.data.updatedAt || '');
      const remoteTs = Date.parse(remote.updatedAt || '');

      const applyRemote = function () {
        store.replaceData(remote, true);
        markSynced();
        renderAll();
        showToast('ドライブから取得しました。', 'ok');
      };

      if (Number.isFinite(localTs) && Number.isFinite(remoteTs) && localTs > remoteTs) {
        state.syncBusy = false;
        renderSyncStatus();
        openModal({
          title: 'ローカルの方が新しいです',
          body: 'ローカル更新: ' + formatDateTimeShort(store.data.updatedAt) + '\nドライブ更新: ' + formatDateTimeShort(remote.updatedAt) + '\nドライブの内容でローカルを上書きしますか？',
          actions: [
            { label: 'キャンセル', className: 'btn-secondary' },
            { label: 'ドライブで上書き', className: 'btn-danger', onClick: applyRemote }
          ]
        });
        return;
      }

      applyRemote();
    } catch (err) {
      state.syncState = 'error';
      state.syncError = err.message;
      showToast(err.message, 'error');
    } finally {
      state.syncBusy = false;
      renderSyncStatus();
    }
  }

  async function pushToDrive(options) {
    const opts = options || {};
    if (state.syncBusy) return;
    state.syncBusy = true;
    state.syncError = '';
    renderSyncStatus();
    try {
      const res = await GasSyncAdapter.save(syncConfig, store.data, {
        backup: Boolean(opts.backup),
        force: Boolean(opts.force)
      });
      markSynced();
      if (!opts.silent) {
        const msg = res.backedUp
          ? '送信完了（バックアップ作成済）'
          : 'ドライブへ送信しました。';
        showToast(msg, 'ok');
      }
    } catch (err) {
      state.syncState = 'error';
      state.syncError = err.message;
      if (err.status === 409) {
        state.syncBusy = false;
        renderSyncStatus();
        openModal({
          title: '同期の競合',
          body: 'ドライブ側に新しいデータがあります（' + formatDateTimeShort(err.remoteUpdatedAt) + '）。どちらを優先しますか？',
          actions: [
            { label: '閉じる', className: 'btn-secondary' },
            {
              label: 'ドライブを取得',
              className: 'btn-secondary',
              onClick: function () {
                if (err.remoteData) {
                  store.replaceData(err.remoteData, true);
                  markSynced();
                  renderAll();
                  showToast('ドライブのデータを取り込みました。', 'ok');
                } else {
                  pullFromDrive();
                }
              }
            },
            {
              label: 'ローカルで上書き',
              className: 'btn-danger',
              onClick: function () {
                pushToDrive({ backup: true, force: true });
              }
            }
          ]
        });
        return;
      }
      showToast(opts.silent ? '自動同期に失敗: ' + err.message : err.message, 'error');
    } finally {
      state.syncBusy = false;
      renderSyncStatus();
    }
  }

  // =========================================================================
  // タブ切り替え
  // =========================================================================

  function switchTab(tab) {
    const valid = ['calendar', 'notes', 'settings'];
    state.activeTab = valid.indexOf(tab) !== -1 ? tab : 'calendar';

    const titleMap = {
      calendar: 'カレンダー',
      notes: '銘柄メモ',
      settings: '設定'
    };
    $('header-view-title').textContent = titleMap[state.activeTab];

    const shell = document.querySelector('.app-shell');
    if (shell) {
      shell.classList.toggle('is-calendar-view', state.activeTab === 'calendar');
    }

    valid.forEach(function (name) {
      const sec = $('view-' + name);
      const isCurrent = name === state.activeTab;
      sec.hidden = !isCurrent;
      sec.classList.toggle('active', isCurrent);
    });

    document.querySelectorAll('.nav-btn').forEach(function (btn) {
      const isCurrent = btn.getAttribute('data-tab') === state.activeTab;
      btn.classList.toggle('active', isCurrent);
      if (isCurrent) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });

    if (state.activeTab === 'calendar') renderCalendar();
    if (state.activeTab === 'notes') renderNotes();
    if (state.activeTab === 'settings') renderSettings();
  }

  // =========================================================================
  // カレンダー画面
  // =========================================================================

  function renderCalendar() {
    const year = state.viewYear;
    const month = state.viewMonth;
    const todayStr = getTodayStr();

    const stats = store.getMonthStats(year, month);
    const recent7 = store.getRecent7DaysG(todayStr);
    const streak = store.getRestStreak(todayStr);
    const target = store.data.settings.weeklyTargetG;

    $('summary-month-g').textContent = formatGrams(stats.monthG);
    $('summary-month-rest').textContent = String(stats.monthRest);
    $('summary-streak').textContent = String(streak);
    $('summary-7d-g').textContent = formatGrams(recent7);
    $('summary-target-g').textContent = String(target);

    const pct = target > 0 ? Math.min(100, Math.round((recent7 / target) * 100)) : 0;
    const bar = $('summary-7d-bar');
    bar.style.width = pct + '%';
    bar.className = 'progress-fill' + (recent7 > target ? ' over' : recent7 >= target * 0.8 ? ' warn' : '');

    $('cal-month-label').textContent = year + '年' + (month + 1) + '月';

    const grid = $('calendar-grid');
    grid.innerHTML = '';

    const firstDay = new Date(year, month, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    for (let i = 0; i < startWeekday; i += 1) {
      const empty = document.createElement('div');
      empty.className = 'cal-cell is-empty';
      grid.appendChild(empty);
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateStr = year + '-' + pad2(month + 1) + '-' + pad2(day);
      const dow = (startWeekday + day - 1) % 7;
      const isToday = dateStr === todayStr;
      const isRest = store.isRestDay(dateStr);
      const dayG = store.getDayTotalG(dateStr);
      const logsCount = store.getLogsByDate(dateStr).length;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cal-cell';
      if (dow === 0) btn.classList.add('is-sun');
      if (dow === 6) btn.classList.add('is-sat');
      if (isToday) btn.classList.add('is-today');

      let badgeHtml = '<span class="cal-badge cal-badge-zero"></span>';
      if (isRest) {
        btn.classList.add('is-rest');
        badgeHtml = '<span class="cal-badge cal-badge-rest">休</span>';
      } else if (logsCount > 0) {
        if (dayG > 40) {
          btn.classList.add('is-high');
          badgeHtml = '<span class="cal-badge cal-badge-high">' + formatGrams(dayG) + 'g</span>';
        } else if (dayG > 20) {
          btn.classList.add('is-mid');
          badgeHtml = '<span class="cal-badge cal-badge-mid">' + formatGrams(dayG) + 'g</span>';
        } else {
          btn.classList.add('is-low');
          badgeHtml = '<span class="cal-badge cal-badge-low">' + formatGrams(dayG) + 'g</span>';
        }
      }

      btn.setAttribute('aria-label', formatJapaneseDate(dateStr) + (isRest ? ' 休肝日' : logsCount > 0 ? ' ' + formatGrams(dayG) + 'g' : ' 記録なし'));
      btn.innerHTML = '<span class="cal-day-num">' + day + '</span>' + badgeHtml;
      btn.addEventListener('click', function () {
        openEntrySheet(dateStr);
      });
      grid.appendChild(btn);
    }
  }

  // =========================================================================
  // 入力画面（日付固定・全画面シート）
  // =========================================================================

  function makeDraftKey(drinkTypeId, abv) {
    return String(drinkTypeId) + '::' + round1(abv).toFixed(1);
  }

  function createEmptyDraft(drinkTypeId, abv) {
    return {
      drinkTypeId: String(drinkTypeId),
      abv: round1(abv),
      qtyByVolId: {},
      idByVolId: {},
      brand: '',
      note: ''
    };
  }

  function getActiveAbv(dt) {
    if (!dt) return 5.0;
    const saved = state.entry.activeAbvByDrink[dt.id];
    if (saved != null && Number.isFinite(Number(saved))) {
      return round1(saved);
    }
    return dt.id === CUSTOM_DRINK_ID
      ? (Number.isFinite(Number(state.entry.customDrink.defaultAbv)) ? round1(state.entry.customDrink.defaultAbv) : 5.0)
      : round1(dt.defaultAbv);
  }

  function getOrCreateDraft(drinkTypeId, abv) {
    const key = makeDraftKey(drinkTypeId, abv);
    if (!state.entry.draftsByKey[key]) {
      state.entry.draftsByKey[key] = createEmptyDraft(drinkTypeId, abv);
    }
    return state.entry.draftsByKey[key];
  }

  function getDraftQtyForDraft(draft) {
    if (!draft) return 0;
    return Object.keys(draft.qtyByVolId).reduce(function (sum, key) {
      return sum + (Number(draft.qtyByVolId[key]) || 0);
    }, 0);
  }

  function getActiveDrinkType() {
    if (state.entry.selectedDrinkTypeId === CUSTOM_DRINK_ID) {
      return {
        id: CUSTOM_DRINK_ID,
        name: String(state.entry.customDrink.name || '').trim() || 'その他',
        defaultAbv: Number.isFinite(Number(state.entry.customDrink.defaultAbv))
          ? round1(state.entry.customDrink.defaultAbv)
          : 5.0,
        volumeGroupId: state.entry.customDrink.volumeGroupId || null,
        isCustom: true
      };
    }
    let dt = store.getDrinkTypeById(state.entry.selectedDrinkTypeId);
    if (!dt) {
      const sorted = store.getSortedDrinkTypes();
      dt = sorted[0] || null;
      state.entry.selectedDrinkTypeId = dt ? dt.id : null;
    }
    return dt;
  }

  function getDraftTotalQty(drinkTypeId) {
    return Object.keys(state.entry.draftsByKey).reduce(function (sum, key) {
      const draft = state.entry.draftsByKey[key];
      if (!draft || draft.drinkTypeId !== drinkTypeId) return sum;
      return sum + getDraftQtyForDraft(draft);
    }, 0);
  }

  function getAbvSummaryListForDrink(drinkTypeId, activeAbv) {
    const totals = new Map();
    const activeKey = round1(activeAbv).toFixed(1);
    totals.set(activeKey, { abv: round1(activeAbv), qty: 0 });

    Object.keys(state.entry.draftsByKey).forEach(function (key) {
      const draft = state.entry.draftsByKey[key];
      if (!draft || draft.drinkTypeId !== drinkTypeId) return;
      const qty = getDraftQtyForDraft(draft);
      if (qty <= 0) return;
      const abvKey = round1(draft.abv).toFixed(1);
      const cur = totals.get(abvKey) || { abv: round1(draft.abv), qty: 0 };
      cur.qty += qty;
      totals.set(abvKey, cur);
    });

    state.entry.extraItems.forEach(function (item) {
      if (item.drinkTypeId !== drinkTypeId) return;
      const abvKey = round1(item.abv).toFixed(1);
      const cur = totals.get(abvKey) || { abv: round1(item.abv), qty: 0 };
      cur.qty += Number(item.quantity) || 0;
      totals.set(abvKey, cur);
    });

    if (totals.size < 2) {
      return [];
    }

    return Array.from(totals.entries())
      .sort(function (a, b) { return a[1].abv - b[1].abv; })
      .map(function (entry) {
        return {
          abv: entry[1].abv,
          qty: entry[1].qty,
          isActive: entry[0] === activeKey
        };
      });
  }

  function getExtraCountForDrink(drinkTypeId) {
    return state.entry.extraItems.reduce(function (sum, item) {
      return item.drinkTypeId === drinkTypeId ? sum + (Number(item.quantity) || 0) : sum;
    }, 0);
  }

  function buildEntriesFromDrafts() {
    const entries = [];
    Object.keys(state.entry.draftsByKey).forEach(function (key) {
      const draft = state.entry.draftsByKey[key];
      if (!draft) return;

      const dtId = draft.drinkTypeId;
      const isCustom = dtId === CUSTOM_DRINK_ID;
      const dt = isCustom
        ? {
          id: CUSTOM_DRINK_ID,
          name: String(state.entry.customDrink.name || '').trim() || 'その他',
          defaultAbv: Number.isFinite(Number(state.entry.customDrink.defaultAbv))
            ? round1(state.entry.customDrink.defaultAbv)
            : 5.0,
          volumeGroupId: state.entry.customDrink.volumeGroupId || null
        }
        : store.getDrinkTypeById(dtId);

      if (!dt || !dt.volumeGroupId) return;
      const group = store.getVolumeGroupById(dt.volumeGroupId);
      const abv = round1(draft.abv);

      Object.keys(draft.qtyByVolId).forEach(function (volId) {
        const qty = Number(draft.qtyByVolId[volId]) || 0;
        if (qty <= 0) return;
        const item = group ? group.items.find(function (it) { return it.id === volId; }) : null;
        if (!item) return;
        entries.push({
          id: draft.idByVolId && draft.idByVolId[volId] ? draft.idByVolId[volId] : null,
          drinkTypeId: dt.id,
          drinkName: dt.name,
          volumeGroupId: dt.volumeGroupId,
          volumeId: item.id,
          volumeLabel: item.label,
          ml: item.ml,
          abv: abv,
          quantity: qty,
          brand: String(draft.brand || '').trim(),
          note: String(draft.note || '').trim()
        });
      });
    });
    return entries;
  }

  function getAllCurrentEntries() {
    return state.entry.extraItems.concat(buildEntriesFromDrafts());
  }

  function serializeEntriesSnapshot(entries) {
    const normalized = entries.map(function (e) {
      return [
        String(e.drinkTypeId || ''),
        String(e.drinkName || ''),
        String(e.volumeId || 'custom'),
        String(e.volumeLabel || ''),
        Number(e.ml) || 0,
        round1(Number(e.abv) || 0),
        Math.round(Number(e.quantity) || 0),
        String(e.brand || '').trim(),
        String(e.note || '').trim()
      ].join('|');
    }).sort();
    return JSON.stringify(normalized);
  }

  function hasUnsavedEntryChanges() {
    return serializeEntriesSnapshot(getAllCurrentEntries()) !== state.entry.initialSnapshot;
  }

  function hydrateEntryFromLogs(dateStr) {
    const logs = store.getLogsByDate(dateStr);
    const draftsByKey = {};
    const activeAbvByDrink = {};
    const memoProfileByKey = {};
    const extraItems = [];
    let firstDrinkTypeId = null;

    logs.forEach(function (log) {
      const dt = store.getDrinkTypeById(log.drinkTypeId);
      const group = dt ? store.getVolumeGroupById(dt.volumeGroupId) : null;
      const volItem = (group && log.volumeId !== 'custom')
        ? group.items.find(function (it) { return it.id === log.volumeId; })
        : null;

      if (!dt || !volItem) {
        extraItems.push({
          id: log.id,
          drinkTypeId: log.drinkTypeId,
          drinkName: log.drinkName,
          volumeId: log.volumeId,
          volumeLabel: log.volumeLabel,
          ml: log.ml,
          abv: log.abv,
          quantity: log.quantity,
          brand: log.brand || '',
          note: log.note || ''
        });
        return;
      }

      const logAbv = round1(log.abv);
      const draftKey = makeDraftKey(dt.id, logAbv);
      const memoProfileKey = [String(log.brand || '').trim(), String(log.note || '').trim()].join('|');

      if (activeAbvByDrink[dt.id] == null) {
        activeAbvByDrink[dt.id] = logAbv;
      }
      if (!firstDrinkTypeId) firstDrinkTypeId = dt.id;

      if (!memoProfileByKey[draftKey]) {
        memoProfileByKey[draftKey] = memoProfileKey;
        draftsByKey[draftKey] = createEmptyDraft(dt.id, logAbv);
        draftsByKey[draftKey].brand = String(log.brand || '');
        draftsByKey[draftKey].note = String(log.note || '');
      }

      if (memoProfileByKey[draftKey] === memoProfileKey) {
        const draft = draftsByKey[draftKey];
        draft.qtyByVolId[volItem.id] = (Number(draft.qtyByVolId[volItem.id]) || 0) + (Number(log.quantity) || 1);
        if (!draft.idByVolId[volItem.id]) {
          draft.idByVolId[volItem.id] = log.id;
        }
      } else {
        extraItems.push({
          id: log.id,
          drinkTypeId: log.drinkTypeId,
          drinkName: log.drinkName,
          volumeId: log.volumeId,
          volumeLabel: log.volumeLabel,
          ml: log.ml,
          abv: logAbv,
          quantity: log.quantity,
          brand: log.brand || '',
          note: log.note || ''
        });
      }
    });

    return {
      draftsByKey: draftsByKey,
      activeAbvByDrink: activeAbvByDrink,
      extraItems: extraItems,
      firstDrinkTypeId: firstDrinkTypeId
    };
  }

  function openEntrySheet(dateStr) {
    const sorted = store.getSortedDrinkTypes();
    const hydrated = hydrateEntryFromLogs(dateStr);

    state.selectedDate = dateStr;
    state.entry.isOpen = true;
    state.entry.dateStr = dateStr;
    state.entry.selectedDrinkTypeId = hydrated.firstDrinkTypeId || (sorted[0] ? sorted[0].id : CUSTOM_DRINK_ID);
    state.entry.abvPanelOpen = false;
    state.entry.memoPanelOpen = false;
    state.entry.drinksExpanded = false;
    state.entry.volumesExpanded = false;
    state.entry.customDrink = {
      name: '',
      defaultAbv: 5.0,
      volumeGroupId: null
    };
    state.entry.customUnitId = store.getVolumeUnitById(state.entry.customUnitId).id;
    state.entry.draftsByKey = hydrated.draftsByKey;
    state.entry.activeAbvByDrink = hydrated.activeAbvByDrink;
    state.entry.customQty = 1;
    state.entry.extraItems = hydrated.extraItems;
    state.entry.initialSnapshot = serializeEntriesSnapshot(getAllCurrentEntries());

    $('entry-custom-drink-name').value = '';
    $('custom-volume-amount').value = '';
    $('custom-qty-value').textContent = '1';

    $('sheet-entry').hidden = false;
    renderEntrySheet();
    updateBodyScrollLock();
  }

  async function closeEntrySheet() {
    if (hasUnsavedEntryChanges()) {
      const ok = await confirmDialog(
        '未保存の変更があります',
        '変更内容を破棄して閉じますか？',
        '破棄して閉じる',
        'btn-danger'
      );
      if (!ok) return;
    }

    state.entry.isOpen = false;
    $('sheet-entry').hidden = true;
    renderCalendar();
    updateBodyScrollLock();
  }

  async function handleToggleRestDayInEntry() {
    syncDraftTextInputs();
    const dateStr = state.entry.dateStr;
    const isRest = store.isRestDay(dateStr);

    if (isRest) {
      store.toggleRestDay(dateStr, { clearLogs: false });
      showToast('休肝日を解除しました。', 'ok');
      renderEntrySheet();
      renderCalendar();
      scheduleAutoSync();
      return;
    }

    const existingLogs = store.getLogsByDate(dateStr);
    const currentEntries = getAllCurrentEntries();
    if (existingLogs.length > 0 || currentEntries.length > 0) {
      const ok = await confirmDialog(
        '休肝日に切り替えますか？',
        formatShortJapaneseDate(dateStr) + ' の飲酒記録を削除して休肝日に変更しますか？',
        '削除して休肝日にする',
        'btn-danger'
      );
      if (!ok) return;
    }

    store.toggleRestDay(dateStr, { clearLogs: true });
    state.entry.isOpen = false;
    $('sheet-entry').hidden = true;
    renderCalendar();
    updateBodyScrollLock();
    scheduleAutoSync();
    showToast('休肝日にしました。', 'ok');
  }

  function syncDraftTextInputs() {
    const dt = getActiveDrinkType();
    if (!dt) return;
    const activeAbv = getActiveAbv(dt);
    const draft = getOrCreateDraft(dt.id, activeAbv);
    draft.brand = $('entry-brand-input').value;
    draft.note = $('entry-note-input').value;
  }

  function renderBrandSuggestions() {
    const datalist = $('brand-suggestions');
    datalist.innerHTML = store.getAllBrands().map(function (b) {
      return '<option value="' + escapeHtml(b) + '"></option>';
    }).join('');
  }

  function renderAbvChips(dt, activeAbv) {
    const chipsEl = $('entry-abv-chips');
    if (!dt) {
      chipsEl.hidden = true;
      chipsEl.innerHTML = '';
      return;
    }

    const list = getAbvSummaryListForDrink(dt.id, activeAbv);
    if (list.length === 0) {
      chipsEl.hidden = true;
      chipsEl.innerHTML = '';
      return;
    }

    chipsEl.hidden = false;
    chipsEl.innerHTML = list.map(function (item) {
      const badge = item.qty > 0 ? '<span class="chip-count-badge">' + item.qty + '</span>' : '';
      return '<button type="button" class="abv-chip' + (item.isActive ? ' active' : '') + '" data-switch-abv="' + item.abv.toFixed(1) + '">'
        + '<span>' + formatGrams(item.abv) + '%</span>' + badge
        + '</button>';
    }).join('');

    chipsEl.querySelectorAll('[data-switch-abv]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        syncDraftTextInputs();
        state.entry.activeAbvByDrink[dt.id] = round1(Number(btn.getAttribute('data-switch-abv')));
        renderEntrySheet();
      });
    });
  }

  function renderMemoHeader() {
    const dt = getActiveDrinkType();
    const draft = dt ? getOrCreateDraft(dt.id, getActiveAbv(dt)) : null;
    const brand = draft ? String(draft.brand || '').trim() : '';
    const note = draft ? String(draft.note || '').trim() : '';

    let summary = '';
    if (brand) {
      summary = brand;
    } else if (note) {
      summary = note.length > 14 ? note.slice(0, 14) + '…' : note;
    }

    $('entry-memo-summary').textContent = summary;
    $('entry-memo-panel').hidden = !state.entry.memoPanelOpen;
    $('entry-memo-bar').setAttribute('aria-expanded', state.entry.memoPanelOpen ? 'true' : 'false');
    $('entry-memo-toggle-btn').textContent = state.entry.memoPanelOpen ? '閉じる' : (summary ? '編集' : '入力');
  }

  function countChipRows(chips) {
    let rows = 0;
    let lastTop = null;
    chips.forEach(function (el) {
      if (el.hidden) return;
      const top = el.offsetTop;
      if (lastTop === null || Math.abs(top - lastTop) > 4) {
        rows += 1;
        lastTop = top;
      }
    });
    return rows;
  }

  function applyDrinkChipsCollapse() {
    const container = $('entry-drink-chips');
    const expandBtn = $('entry-drink-expand-btn');
    if (!container || !expandBtn || $('sheet-entry').hidden) return;

    const allChips = Array.from(container.querySelectorAll('.drink-chip'));
    if (allChips.length === 0) {
      expandBtn.hidden = true;
      return;
    }

    const otherBtn = allChips.find(function (el) { return el.getAttribute('data-drink-id') === CUSTOM_DRINK_ID; });
    const drinkChips = allChips.filter(function (el) { return el !== otherBtn; });

    // 一旦すべて表示して本来の行数を測る
    allChips.forEach(function (el) { el.hidden = false; });
    const totalRows = countChipRows(allChips);

    if (totalRows <= 2) {
      expandBtn.hidden = true;
      return;
    }

    if (state.entry.drinksExpanded) {
      expandBtn.textContent = '折りたたむ';
      expandBtn.hidden = false;
      return;
    }

    // 選択中チップが3段目以降にならないよう確認しつつ、後ろの非アクティブ酒種から隠して2段に収める
    let hiddenCount = 0;
    const removable = drinkChips.slice().reverse();
    for (let i = 0; i < removable.length; i += 1) {
      if (countChipRows(allChips) <= 2) break;
      const chip = removable[i];
      if (chip.classList.contains('active')) continue;
      chip.hidden = true;
      hiddenCount += 1;
    }

    // 万一アクティブな後ろのチップが原因で2段を超える場合は展開状態にする
    if (countChipRows(allChips) > 2) {
      allChips.forEach(function (el) { el.hidden = false; });
      state.entry.drinksExpanded = true;
      expandBtn.textContent = '折りたたむ';
      expandBtn.hidden = false;
      return;
    }

    if (hiddenCount > 0) {
      expandBtn.textContent = '他 ' + hiddenCount + ' 件を表示';
      expandBtn.hidden = false;
    } else {
      expandBtn.hidden = true;
    }
  }

  function renderCustomVolumeUnits() {
    const selectEl = $('custom-volume-unit');
    const current = store.getVolumeUnitById(state.entry.customUnitId);
    state.entry.customUnitId = current.id;
    selectEl.innerHTML = store.data.volumeUnits.map(function (u) {
      const sel = u.id === current.id ? ' selected' : '';
      return '<option value="' + escapeHtml(u.id) + '"' + sel + '>' + escapeHtml(u.name) + '</option>';
    }).join('');
    updateCustomVolumePreview();
  }

  function updateCustomVolumePreview() {
    const previewEl = $('custom-volume-ml-preview');
    const unit = store.getVolumeUnitById($('custom-volume-unit').value || state.entry.customUnitId);
    const amount = Number($('custom-volume-amount').value);
    if (!unit || unit.id === 'unit_ml' || !Number.isFinite(amount) || amount <= 0) {
      previewEl.hidden = true;
      previewEl.textContent = '';
      return;
    }
    const ml = convertUnitToMl(amount, unit);
    previewEl.textContent = '= ' + ml + 'ml';
    previewEl.hidden = false;
  }

  function renderEntrySheet() {
    const dateStr = state.entry.dateStr;
    const dt = getActiveDrinkType();
    const isCustomDrink = Boolean(dt && dt.id === CUSTOM_DRINK_ID);
    const isRest = store.isRestDay(dateStr);
    const allEntries = getAllCurrentEntries();
    const currentTotalG = round1(allEntries.reduce(function (sum, item) {
      return sum + calcPureAlcoholG(item.ml, item.abv, item.quantity);
    }, 0));

    $('entry-date-title').textContent = formatShortJapaneseDate(dateStr) + ' の記録';
    $('entry-date-total').textContent = isRest && allEntries.length === 0
      ? '休肝日'
      : '合計: ' + formatGrams(currentTotalG) + 'g';
    $('entry-sort-hint').textContent = store.data.settings.sortByFrequency ? '頻度順' : '登録順';

    const restBtn = $('entry-toggle-rest-btn');
    if (isRest) {
      restBtn.textContent = '休肝日を解除';
      restBtn.classList.add('is-active');
    } else {
      restBtn.textContent = '休肝日にする';
      restBtn.classList.remove('is-active');
    }

    renderBrandSuggestions();
    renderCustomVolumeUnits();

    // 1. 酒種チップ（登録済み・編集中数量をバッジ表示 + 末尾に「その他」）
    const drinkChipsEl = $('entry-drink-chips');
    const sortedDrinks = store.getSortedDrinkTypes();
    const drinkChipsHtml = sortedDrinks.map(function (d) {
      const active = dt && d.id === dt.id;
      const queuedCount = getDraftTotalQty(d.id) + getExtraCountForDrink(d.id);
      const badge = queuedCount > 0 ? '<span class="chip-count-badge">' + queuedCount + '</span>' : '';
      return '<button type="button" class="drink-chip' + (active ? ' active' : '') + '" data-drink-id="' + escapeHtml(d.id) + '">'
        + '<span>' + escapeHtml(d.name) + '</span>' + badge
        + '</button>';
    }).join('');

    const customQueued = getDraftTotalQty(CUSTOM_DRINK_ID) + getExtraCountForDrink(CUSTOM_DRINK_ID);
    const customBadge = customQueued > 0 ? '<span class="chip-count-badge">' + customQueued + '</span>' : '';
    const customLabel = isCustomDrink && state.entry.customDrink.name.trim()
      ? 'その他: ' + escapeHtml(state.entry.customDrink.name.trim())
      : 'その他';
    const otherChipHtml = '<button type="button" class="drink-chip drink-chip-other' + (isCustomDrink ? ' active' : '') + '" data-drink-id="' + CUSTOM_DRINK_ID + '">'
      + '<span>' + customLabel + '</span>' + customBadge
      + '</button>';

    drinkChipsEl.innerHTML = drinkChipsHtml + otherChipHtml;

    drinkChipsEl.querySelectorAll('.drink-chip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        syncDraftTextInputs();
        const nextId = btn.getAttribute('data-drink-id');
        if (nextId !== state.entry.selectedDrinkTypeId) {
          state.entry.volumesExpanded = false;
        }
        state.entry.selectedDrinkTypeId = nextId;
        state.entry.abvPanelOpen = false;
        state.entry.memoPanelOpen = false;
        renderEntrySheet();
      });
    });

    // 「その他」酒種入力パネル
    $('entry-custom-drink-panel').hidden = !isCustomDrink;
    if (isCustomDrink && document.activeElement !== $('entry-custom-drink-name')) {
      $('entry-custom-drink-name').value = state.entry.customDrink.name || '';
    }

    if (dt) {
      const effectiveAbv = getActiveAbv(dt);
      const draft = getOrCreateDraft(dt.id, effectiveAbv);
      const isOverridden = !isCustomDrink && round1(effectiveAbv) !== round1(dt.defaultAbv);

      // 度数表示
      $('entry-abv-display').textContent = formatGrams(effectiveAbv) + '%';
      $('entry-abv-override-mark').hidden = !isOverridden;
      $('entry-abv-panel').hidden = !state.entry.abvPanelOpen;
      $('entry-abv-toggle-btn').textContent = state.entry.abvPanelOpen ? '閉じる' : '変更';
      $('entry-abv-reset-btn').hidden = !isOverridden;
      if (document.activeElement !== $('entry-abv-input')) {
        $('entry-abv-input').value = formatGrams(effectiveAbv);
      }

      renderAbvChips(dt, effectiveAbv);

      // 新規酒種時の容量グループ選択ボックス
      const customGroupBox = $('entry-custom-group-box');
      const customGroupChipsEl = $('entry-custom-group-chips');
      const customVolBox = $('entry-custom-volume-box');
      const volExpandBtn = $('entry-volume-expand-btn');
      const volListEl = $('entry-volume-list');

      if (isCustomDrink) {
        customGroupBox.hidden = false;
        customGroupChipsEl.innerHTML = store.data.volumeGroups.map(function (g) {
          const active = state.entry.customDrink.volumeGroupId === g.id;
          return '<button type="button" class="drink-chip' + (active ? ' active' : '') + '" data-custom-group-id="' + escapeHtml(g.id) + '">'
            + escapeHtml(g.name)
            + '</button>';
        }).join('');

        customGroupChipsEl.querySelectorAll('[data-custom-group-id]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            const gid = btn.getAttribute('data-custom-group-id');
            if (state.entry.customDrink.volumeGroupId !== gid) {
              state.entry.customDrink.volumeGroupId = gid;
              Object.keys(state.entry.draftsByKey).forEach(function (key) {
                const d = state.entry.draftsByKey[key];
                if (d && d.drinkTypeId === CUSTOM_DRINK_ID) {
                  d.qtyByVolId = {};
                  d.idByVolId = {};
                }
              });
              state.entry.volumesExpanded = false;
              renderEntrySheet();
            }
          });
        });
      } else {
        customGroupBox.hidden = true;
      }

      if (isCustomDrink && !dt.volumeGroupId) {
        $('entry-volume-group-name').textContent = 'グループ未選択';
        volListEl.innerHTML = '<div class="empty-state">先に上の容量グループを選択してください。</div>';
        volExpandBtn.hidden = true;
        customVolBox.hidden = true;
      } else {
        customVolBox.hidden = false;
        const group = store.getVolumeGroupById(dt.volumeGroupId);
        $('entry-volume-group-name').textContent = group ? group.name : '';
        const volItems = store.getSortedVolumeItems(dt.volumeGroupId);

        if (volItems.length === 0) {
          volListEl.innerHTML = '<div class="empty-state">このグループに容量がありません。その他から手入力できます。</div>';
          volExpandBtn.hidden = true;
        } else {
          let hiddenVolCount = 0;
          volListEl.innerHTML = volItems.map(function (item, idx) {
            const qty = Number(draft.qtyByVolId[item.id]) || 0;
            const shouldHide = !state.entry.volumesExpanded && idx >= 4 && qty === 0;
            if (shouldHide) hiddenVolCount += 1;

            const unitG = calcPureAlcoholG(item.ml, effectiveAbv, 1);
            const subText = qty > 0
              ? item.ml + 'ml / 1杯 ' + formatGrams(unitG) + 'g → 計 ' + formatGrams(calcPureAlcoholG(item.ml, effectiveAbv, qty)) + 'g'
              : item.ml + 'ml / ' + formatGrams(unitG) + 'g';
            return '<div class="volume-row' + (qty > 0 ? ' has-qty' : '') + '"' + (shouldHide ? ' hidden' : '') + '>'
              + '<div class="volume-info">'
              + '<div class="volume-label">' + escapeHtml(item.label) + '</div>'
              + '<div class="volume-meta">' + subText + '</div>'
              + '</div>'
              + '<div class="stepper">'
              + '<button type="button" class="stepper-btn" data-vol-action="minus" data-vol-id="' + escapeHtml(item.id) + '" aria-label="' + escapeHtml(item.label) + 'を減らす">−</button>'
              + '<span class="stepper-val">' + qty + '</span>'
              + '<button type="button" class="stepper-btn stepper-btn-plus" data-vol-action="plus" data-vol-id="' + escapeHtml(item.id) + '" aria-label="' + escapeHtml(item.label) + 'を増やす">+</button>'
              + '</div>'
              + '</div>';
          }).join('');

          if (hiddenVolCount > 0) {
            volExpandBtn.textContent = '他 ' + hiddenVolCount + ' 件を表示';
            volExpandBtn.hidden = false;
          } else if (state.entry.volumesExpanded && volItems.length > 4) {
            volExpandBtn.textContent = '折りたたむ';
            volExpandBtn.hidden = false;
          } else {
            volExpandBtn.hidden = true;
          }

          volListEl.querySelectorAll('.stepper-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
              syncDraftTextInputs();
              const volId = btn.getAttribute('data-vol-id');
              const action = btn.getAttribute('data-vol-action');
              const cur = Number(draft.qtyByVolId[volId]) || 0;
              const next = action === 'plus' ? cur + 1 : Math.max(0, cur - 1);
              if (next === 0) {
                delete draft.qtyByVolId[volId];
                if (draft.idByVolId) delete draft.idByVolId[volId];
              } else {
                draft.qtyByVolId[volId] = next;
              }
              renderEntrySheet();
            });
          });
        }
      }

      // 銘柄・コメント復元（入力中は上書きしない）
      if (document.activeElement !== $('entry-brand-input')) {
        $('entry-brand-input').value = draft.brand || '';
      }
      if (document.activeElement !== $('entry-note-input')) {
        $('entry-note-input').value = draft.note || '';
      }
    }

    renderMemoHeader();
    renderEntryExtraItems();
    renderEntryFooter();
    applyDrinkChipsCollapse();
  }

  function renderEntryExtraItems() {
    const section = $('entry-extra-section');
    const listEl = $('entry-extra-list');
    if (state.entry.extraItems.length === 0) {
      section.hidden = true;
      listEl.innerHTML = '';
      return;
    }

    section.hidden = false;
    listEl.innerHTML = state.entry.extraItems.map(function (item, idx) {
      const g = calcPureAlcoholG(item.ml, item.abv, item.quantity);
      const memoParts = [];
      if (item.brand) memoParts.push(escapeHtml(item.brand));
      if (item.note) memoParts.push(escapeHtml(item.note));
      const memoHtml = memoParts.length > 0 ? '<div class="entry-item-sub">' + memoParts.join(' / ') + '</div>' : '';
      return '<div class="entry-item-row">'
        + '<div class="entry-item-info">'
        + '<div class="entry-item-title">' + escapeHtml(item.drinkName) + ' ' + escapeHtml(item.volumeLabel) + ' × ' + item.quantity + '</div>'
        + '<div class="entry-item-sub">' + item.ml + 'ml / ' + formatGrams(item.abv) + '% / ' + formatGrams(g) + 'g</div>'
        + memoHtml
        + '</div>'
        + '<button type="button" class="btn-danger-outline btn-compact" data-remove-extra="' + idx + '" aria-label="項目を削除">×</button>'
        + '</div>';
    }).join('');

    listEl.querySelectorAll('[data-remove-extra]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const idx = Number(btn.getAttribute('data-remove-extra'));
        state.entry.extraItems.splice(idx, 1);
        renderEntrySheet();
      });
    });
  }

  function renderEntryFooter() {
    const all = getAllCurrentEntries();
    const totalG = round1(all.reduce(function (sum, item) {
      return sum + calcPureAlcoholG(item.ml, item.abv, item.quantity);
    }, 0));
    const hasChanges = hasUnsavedEntryChanges();

    $('entry-batch-count').textContent = all.length + '件';
    $('entry-batch-grams').textContent = formatGrams(totalG) + 'g';
    $('entry-submit-btn').disabled = all.length === 0 && !hasChanges;
  }

  function stageCurrentDrinkDraft() {
    syncDraftTextInputs();
    const dt = getActiveDrinkType();
    if (!dt) return;
    if (dt.id === CUSTOM_DRINK_ID && !dt.volumeGroupId) {
      showToast('先に容量グループを選択してください。', 'error');
      return;
    }
    const abv = getActiveAbv(dt);
    const draftKey = makeDraftKey(dt.id, abv);
    const draft = getOrCreateDraft(dt.id, abv);
    const group = store.getVolumeGroupById(dt.volumeGroupId);

    const added = [];
    Object.keys(draft.qtyByVolId).forEach(function (volId) {
      const qty = Number(draft.qtyByVolId[volId]) || 0;
      if (qty <= 0) return;
      const item = group ? group.items.find(function (it) { return it.id === volId; }) : null;
      if (!item) return;
      added.push({
        id: draft.idByVolId && draft.idByVolId[volId] ? draft.idByVolId[volId] : null,
        drinkTypeId: dt.id,
        drinkName: dt.name,
        volumeGroupId: dt.volumeGroupId,
        volumeId: item.id,
        volumeLabel: item.label,
        ml: item.ml,
        abv: abv,
        quantity: qty,
        brand: String(draft.brand || '').trim(),
        note: String(draft.note || '').trim()
      });
    });

    if (added.length === 0) {
      showToast('先に容量の数量を1以上にしてください。', 'error');
      return;
    }

    state.entry.extraItems = state.entry.extraItems.concat(added);
    state.entry.draftsByKey[draftKey] = createEmptyDraft(dt.id, abv);
    state.entry.abvPanelOpen = false;
    state.entry.memoPanelOpen = false;
    $('entry-brand-input').value = '';
    $('entry-note-input').value = '';
    renderEntrySheet();
    showToast(added.length + '件を別銘柄として追加しました。', 'ok');
  }

  function handleAddCustomVolume() {
    syncDraftTextInputs();
    const dt = getActiveDrinkType();
    if (!dt) return;
    if (dt.id === CUSTOM_DRINK_ID && !dt.volumeGroupId) {
      showToast('先に容量グループを選択してください。', 'error');
      return;
    }
    const amount = Number($('custom-volume-amount').value);
    const unit = store.getVolumeUnitById($('custom-volume-unit').value || state.entry.customUnitId);
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast('容量を0より大きい数値で入力してください。', 'error');
      return;
    }
    const ml = convertUnitToMl(amount, unit);
    if (!Number.isFinite(ml) || ml < 1 || ml > 10000) {
      showToast('換算後の容量が1〜10000mlの範囲になるよう入力してください。', 'error');
      return;
    }
    const volumeLabel = formatCustomVolumeLabel(amount, unit);
    const abv = getActiveAbv(dt);
    const draft = getOrCreateDraft(dt.id, abv);

    // ここではマスタに書き込まず、仮項目として追加する（「登録」押下時に確定登録）
    state.entry.extraItems.push({
      id: null,
      drinkTypeId: dt.id,
      drinkName: dt.name,
      volumeGroupId: dt.volumeGroupId,
      volumeId: 'custom',
      volumeLabel: volumeLabel,
      ml: ml,
      abv: abv,
      quantity: state.entry.customQty,
      brand: String(draft.brand || '').trim(),
      note: String(draft.note || '').trim(),
      pendingMasterVolume: true
    });

    $('custom-volume-amount').value = '';
    state.entry.customQty = 1;
    $('custom-qty-value').textContent = '1';
    renderEntrySheet();
    showToast('「' + volumeLabel + '（' + ml + 'ml）」を追加しました。', 'ok');
  }

  function handleSubmitEntry() {
    syncDraftTextInputs();
    const all = getAllCurrentEntries();
    if (all.length === 0 && !hasUnsavedEntryChanges()) return;

    // 手入力酒種が1件以上含まれていれば、登録時に酒種名・グループを検証してマスタへ確定登録する
    const firstCustomEntry = all.find(function (e) { return e.drinkTypeId === CUSTOM_DRINK_ID; });
    if (firstCustomEntry) {
      const customName = String(state.entry.customDrink.name || '').trim();
      const customGroupId = state.entry.customDrink.volumeGroupId;
      if (!customName) {
        showToast('新しい酒種名を入力してください。', 'error');
        $('entry-custom-drink-name').focus();
        return;
      }
      if (!customGroupId) {
        showToast('新しい酒種の容量グループを選択してください。', 'error');
        return;
      }
      const createdDrink = store.ensureDrinkType(customName, firstCustomEntry.abv, customGroupId);
      all.forEach(function (entry) {
        if (entry.drinkTypeId === CUSTOM_DRINK_ID) {
          entry.drinkTypeId = createdDrink.id;
          entry.drinkName = createdDrink.name;
          entry.volumeGroupId = createdDrink.volumeGroupId;
        }
      });
    }

    // 手入力容量が1件以上含まれていれば、登録時に各容量グループのマスタへ自動登録する
    all.forEach(function (entry) {
      if (!entry.pendingMasterVolume) return;
      const dt = store.getDrinkTypeById(entry.drinkTypeId);
      const targetGroupId = entry.volumeGroupId || (dt ? dt.volumeGroupId : null);
      if (!targetGroupId) return;
      const createdVol = store.ensureVolumeItem(targetGroupId, entry.volumeLabel, entry.ml);
      if (createdVol) {
        entry.volumeId = createdVol.id;
        entry.volumeLabel = createdVol.label;
        entry.ml = createdVol.ml;
      }
    });

    const count = store.replaceDayLogs(state.entry.dateStr, all);
    state.entry.isOpen = false;
    state.entry.extraItems = [];
    state.entry.draftsByKey = {};
    state.entry.activeAbvByDrink = {};
    state.entry.abvPanelOpen = false;
    state.entry.memoPanelOpen = false;
    state.entry.drinksExpanded = false;
    state.entry.volumesExpanded = false;
    state.entry.customDrink = { name: '', defaultAbv: 5.0, volumeGroupId: null };
    $('entry-custom-drink-name').value = '';
    $('entry-brand-input').value = '';
    $('entry-note-input').value = '';
    $('sheet-entry').hidden = true;

    renderCalendar();
    updateBodyScrollLock();
    scheduleAutoSync();
    showToast(count > 0 ? '登録しました。' : '記録を削除しました。', 'ok');
  }

  // =========================================================================
  // 銘柄メモ画面
  // =========================================================================

  function renderNotes() {
    const noteLogs = store.data.logs.filter(function (l) {
      return (l.brand && l.brand.trim()) || (l.note && l.note.trim());
    });

    // 酒種フィルタチップ
    const drinkNames = Array.from(new Set(noteLogs.map(function (l) { return l.drinkName; })));
    const filterEl = $('notes-drink-filter');
    const chips = ['all'].concat(drinkNames);
    if (chips.indexOf(state.notesDrinkFilter) === -1) {
      state.notesDrinkFilter = 'all';
    }

    filterEl.innerHTML = chips.map(function (name) {
      const label = name === 'all' ? 'すべて' : name;
      const active = state.notesDrinkFilter === name;
      return '<button type="button" class="filter-chip' + (active ? ' active' : '') + '" data-filter-drink="' + escapeHtml(name) + '">' + escapeHtml(label) + '</button>';
    }).join('');

    filterEl.querySelectorAll('.filter-chip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.notesDrinkFilter = btn.getAttribute('data-filter-drink');
        renderNotes();
      });
    });

    const query = state.notesQuery.trim().toLowerCase();
    $('notes-search-clear').hidden = !query;

    const filtered = noteLogs
      .filter(function (l) {
        if (state.notesDrinkFilter !== 'all' && l.drinkName !== state.notesDrinkFilter) return false;
        if (!query) return true;
        const hay = (l.brand + ' ' + l.note + ' ' + l.drinkName + ' ' + l.volumeLabel).toLowerCase();
        return hay.indexOf(query) !== -1;
      })
      .sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return a.id < b.id ? 1 : -1;
      });

    $('notes-count').textContent = filtered.length + '件のメモ';

    const listEl = $('notes-list');
    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="card empty-state">該当する銘柄・味コメントはありません。</div>';
      return;
    }

    listEl.innerHTML = filtered.map(function (log) {
      const brandLabel = log.brand ? escapeHtml(log.brand) : '（銘柄未入力）';
      const noteHtml = log.note ? '<p class="note-text">' + escapeHtml(log.note) + '</p>' : '';
      return '<article class="note-card">'
        + '<div class="note-card-head">'
        + '<span class="note-brand">' + brandLabel + '</span>'
        + '<span class="note-date">' + escapeHtml(log.date) + '</span>'
        + '</div>'
        + '<div class="note-spec">' + escapeHtml(log.drinkName) + ' / ' + escapeHtml(log.volumeLabel) + ' × ' + log.quantity + ' / ' + formatGrams(log.abv) + '% / ' + formatGrams(log.pureAlcoholG) + 'g</div>'
        + noteHtml
        + '<div class="note-actions">'
        + '<button type="button" class="btn-secondary btn-compact" data-jump-date="' + escapeHtml(log.date) + '">日付へ</button>'
        + '<button type="button" class="btn-secondary btn-compact" data-edit-note="' + escapeHtml(log.id) + '">編集</button>'
        + '</div>'
        + '</article>';
    }).join('');

    listEl.querySelectorAll('[data-jump-date]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const dStr = btn.getAttribute('data-jump-date');
        const d = parseLocalDate(dStr);
        state.viewYear = d.getFullYear();
        state.viewMonth = d.getMonth();
        switchTab('calendar');
        openEntrySheet(dStr);
      });
    });

    listEl.querySelectorAll('[data-edit-note]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const logId = btn.getAttribute('data-edit-note');
        const target = store.data.logs.find(function (l) { return l.id === logId; });
        if (!target) return;
        openEditNoteModal(target);
      });
    });
  }

  function openEditNoteModal(log) {
    const wrap = document.createElement('div');
    wrap.className = 'form-stack';
    wrap.innerHTML = ''
      + '<label class="field-label"><span>銘柄名</span><input type="text" id="modal-note-brand" class="text-input" list="brand-suggestions"></label>'
      + '<label class="field-label"><span>味・香りのコメント</span><textarea id="modal-note-text" class="textarea-input" rows="3"></textarea></label>';
    wrap.querySelector('#modal-note-brand').value = log.brand || '';
    wrap.querySelector('#modal-note-text').value = log.note || '';

    openModal({
      title: log.date + ' ' + log.drinkName + ' のメモ',
      body: wrap,
      actions: [
        { label: 'キャンセル', className: 'btn-secondary' },
        {
          label: '保存',
          className: 'btn-primary',
          onClick: function () {
            const brand = wrap.querySelector('#modal-note-brand').value;
            const note = wrap.querySelector('#modal-note-text').value;
            store.updateLogNote(log.id, brand, note);
            renderNotes();
            scheduleAutoSync();
            showToast('メモを更新しました。', 'ok');
          }
        }
      ]
    });
  }

  // =========================================================================
  // 設定画面
  // =========================================================================

  function renderSettings() {
    $('gas-url-input').value = syncConfig.gasUrl || '';
    $('gas-token-input').value = syncConfig.token || '';
    $('gas-autosync-toggle').checked = Boolean(syncConfig.autoSync);
    renderSyncStatus();

    $('setting-weekly-target').value = String(store.data.settings.weeklyTargetG);
    $('setting-sort-freq').checked = Boolean(store.data.settings.sortByFrequency);

    // 新規酒種フォームの容量グループ選択肢
    const groupOptionsHtml = store.data.volumeGroups.map(function (g) {
      return '<option value="' + escapeHtml(g.id) + '">' + escapeHtml(g.name) + '</option>';
    }).join('');
    $('new-drink-group').innerHTML = groupOptionsHtml;

    // 酒種マスタ一覧
    const drinkListEl = $('master-drink-list');
    drinkListEl.innerHTML = store.data.drinkTypes.map(function (dt) {
      const grp = store.getVolumeGroupById(dt.volumeGroupId);
      const grpName = grp ? grp.name : '未設定';
      return '<div class="master-item">'
        + '<div class="master-item-info">'
        + '<div class="master-item-name">' + escapeHtml(dt.name) + '</div>'
        + '<div class="master-item-sub">既定 ' + formatGrams(dt.defaultAbv) + '% / ' + escapeHtml(grpName) + ' / 使用 ' + (dt.useCount || 0) + '回</div>'
        + '</div>'
        + '<div class="master-item-actions">'
        + '<button type="button" class="btn-secondary btn-compact" data-edit-drink="' + escapeHtml(dt.id) + '">編集</button>'
        + '<button type="button" class="btn-danger-outline btn-compact" data-del-drink="' + escapeHtml(dt.id) + '">削除</button>'
        + '</div>'
        + '</div>';
    }).join('');

    drinkListEl.querySelectorAll('[data-edit-drink]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const dt = store.getDrinkTypeById(btn.getAttribute('data-edit-drink'));
        if (dt) openEditDrinkModal(dt);
      });
    });

    drinkListEl.querySelectorAll('[data-del-drink]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const dt = store.getDrinkTypeById(btn.getAttribute('data-del-drink'));
        if (!dt) return;
        const ok = await confirmDialog('酒種を削除', '「' + dt.name + '」をマスタから削除しますか？（過去ログは保持されます）', '削除', 'btn-danger');
        if (!ok) return;
        const res = store.deleteDrinkType(dt.id);
        if (!res.ok) {
          showToast(res.error, 'error');
          return;
        }
        renderSettings();
        scheduleAutoSync();
        showToast('削除しました。', 'ok');
      });
    });

    // 単位マスタ一覧
    const unitListEl = $('master-unit-list');
    unitListEl.innerHTML = store.data.volumeUnits.map(function (unit) {
      const isBase = unit.id === 'unit_ml';
      return '<div class="master-item">'
        + '<div class="master-item-info">'
        + '<div class="master-item-name">' + escapeHtml(unit.name) + '</div>'
        + '<div class="master-item-sub">1' + escapeHtml(unit.name) + ' = ' + formatNumberTrim(unit.mlPerUnit) + 'ml</div>'
        + '</div>'
        + '<div class="master-item-actions">'
        + '<button type="button" class="btn-secondary btn-compact" data-edit-unit="' + escapeHtml(unit.id) + '">編集</button>'
        + (isBase ? '' : '<button type="button" class="btn-danger-outline btn-compact" data-del-unit="' + escapeHtml(unit.id) + '">削除</button>')
        + '</div>'
        + '</div>';
    }).join('');

    unitListEl.querySelectorAll('[data-edit-unit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const unit = store.data.volumeUnits.find(function (u) { return u.id === btn.getAttribute('data-edit-unit'); });
        if (unit) openEditUnitModal(unit);
      });
    });

    unitListEl.querySelectorAll('[data-del-unit]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const unit = store.data.volumeUnits.find(function (u) { return u.id === btn.getAttribute('data-del-unit'); });
        if (!unit) return;
        const ok = await confirmDialog('単位を削除', '「' + unit.name + '」を単位マスタから削除しますか？', '削除', 'btn-danger');
        if (!ok) return;
        const res = store.deleteVolumeUnit(unit.id);
        if (!res.ok) {
          showToast(res.error, 'error');
          return;
        }
        renderSettings();
        scheduleAutoSync();
        showToast('削除しました。', 'ok');
      });
    });

    // 容量グループマスタ一覧
    const unitOptionsHtml = store.data.volumeUnits.map(function (u) {
      return '<option value="' + escapeHtml(u.id) + '">' + escapeHtml(u.name) + '</option>';
    }).join('');

    const groupListEl = $('master-group-list');
    groupListEl.innerHTML = store.data.volumeGroups.map(function (group) {
      const itemsHtml = group.items.map(function (item) {
        return '<div class="group-item-row">'
          + '<div class="master-item-info">'
          + '<div class="master-item-name">' + escapeHtml(item.label) + '</div>'
          + '<div class="master-item-sub">' + item.ml + 'ml / 使用 ' + (item.useCount || 0) + '回</div>'
          + '</div>'
          + '<div class="master-item-actions">'
          + '<button type="button" class="btn-secondary btn-compact" data-edit-vol="' + escapeHtml(group.id) + '|' + escapeHtml(item.id) + '">編集</button>'
          + '<button type="button" class="btn-danger-outline btn-compact" data-del-vol="' + escapeHtml(group.id) + '|' + escapeHtml(item.id) + '">×</button>'
          + '</div>'
          + '</div>';
      }).join('');

      return '<div class="group-card">'
        + '<div class="group-card-head">'
        + '<span class="group-card-title">' + escapeHtml(group.name) + '</span>'
        + '<div class="master-item-actions">'
        + '<button type="button" class="btn-secondary btn-compact" data-rename-group="' + escapeHtml(group.id) + '">名前変更</button>'
        + '<button type="button" class="btn-danger-outline btn-compact" data-del-group="' + escapeHtml(group.id) + '">削除</button>'
        + '</div>'
        + '</div>'
        + '<div class="group-items">' + (itemsHtml || '<div class="empty-state">容量項目なし</div>') + '</div>'
        + '<form class="group-add-row" data-add-vol-form="' + escapeHtml(group.id) + '">'
        + '<input type="text" class="text-input" name="label" placeholder="ラベル（空欄なら数値＋単位）">'
        + '<div class="group-add-line">'
        + '<input type="number" class="text-input" name="amount" min="0.1" max="10000" step="any" placeholder="数値" inputmode="decimal" required>'
        + '<select class="select-input" name="unitId" aria-label="単位">' + unitOptionsHtml + '</select>'
        + '<button type="submit" class="btn-primary btn-compact">追加</button>'
        + '</div>'
        + '</form>'
        + '</div>';
    }).join('');

    groupListEl.querySelectorAll('[data-rename-group]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const gid = btn.getAttribute('data-rename-group');
        const grp = store.data.volumeGroups.find(function (g) { return g.id === gid; });
        if (!grp) return;
        const wrap = document.createElement('div');
        wrap.innerHTML = '<label class="field-label"><span>グループ名</span><input type="text" id="modal-grp-name" class="text-input"></label>';
        wrap.querySelector('#modal-grp-name').value = grp.name;
        openModal({
          title: '容量グループ名を変更',
          body: wrap,
          actions: [
            { label: 'キャンセル', className: 'btn-secondary' },
            {
              label: '保存',
              className: 'btn-primary',
              onClick: function () {
                const name = wrap.querySelector('#modal-grp-name').value.trim();
                if (!name) return;
                store.renameVolumeGroup(gid, name);
                renderSettings();
                scheduleAutoSync();
                showToast('変更しました。', 'ok');
              }
            }
          ]
        });
      });
    });

    groupListEl.querySelectorAll('[data-del-group]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const gid = btn.getAttribute('data-del-group');
        const grp = store.data.volumeGroups.find(function (g) { return g.id === gid; });
        if (!grp) return;
        const ok = await confirmDialog('容量グループを削除', '「' + grp.name + '」を削除しますか？', '削除', 'btn-danger');
        if (!ok) return;
        const res = store.deleteVolumeGroup(gid);
        if (!res.ok) {
          showToast(res.error, 'error');
          return;
        }
        renderSettings();
        scheduleAutoSync();
        showToast('削除しました。', 'ok');
      });
    });

    groupListEl.querySelectorAll('[data-edit-vol]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const parts = btn.getAttribute('data-edit-vol').split('|');
        const gid = parts[0];
        const vid = parts[1];
        const grp = store.data.volumeGroups.find(function (g) { return g.id === gid; });
        const item = grp ? grp.items.find(function (it) { return it.id === vid; }) : null;
        if (!item) return;

        const wrap = document.createElement('div');
        wrap.className = 'form-stack';
        wrap.innerHTML = ''
          + '<label class="field-label"><span>表示ラベル</span><input type="text" id="modal-vol-label" class="text-input"></label>'
          + '<label class="field-label"><span>容量 (ml)</span><input type="number" id="modal-vol-ml" class="text-input" min="1" max="5000" step="1" inputmode="numeric"></label>';
        wrap.querySelector('#modal-vol-label').value = item.label;
        wrap.querySelector('#modal-vol-ml').value = String(item.ml);

        openModal({
          title: '容量項目を編集',
          body: wrap,
          actions: [
            { label: 'キャンセル', className: 'btn-secondary' },
            {
              label: '保存',
              className: 'btn-primary',
              onClick: function () {
                const label = wrap.querySelector('#modal-vol-label').value;
                const ml = Number(wrap.querySelector('#modal-vol-ml').value);
                if (!Number.isFinite(ml) || ml < 1) {
                  showToast('容量を正しく入力してください。', 'error');
                  return;
                }
                store.updateVolumeItem(gid, vid, label, ml);
                renderSettings();
                scheduleAutoSync();
                showToast('更新しました。', 'ok');
              }
            }
          ]
        });
      });
    });

    groupListEl.querySelectorAll('[data-del-vol]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const parts = btn.getAttribute('data-del-vol').split('|');
        store.deleteVolumeItem(parts[0], parts[1]);
        renderSettings();
        scheduleAutoSync();
        showToast('削除しました。', 'ok');
      });
    });

    groupListEl.querySelectorAll('[data-add-vol-form]').forEach(function (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        const gid = form.getAttribute('data-add-vol-form');
        const amount = Number(form.elements.amount.value);
        const unit = store.getVolumeUnitById(form.elements.unitId.value);
        if (!Number.isFinite(amount) || amount <= 0) {
          showToast('容量を0より大きい数値で入力してください。', 'error');
          return;
        }
        const ml = convertUnitToMl(amount, unit);
        const rawLabel = form.elements.label.value.trim();
        const label = rawLabel || formatCustomVolumeLabel(amount, unit);
        store.addVolumeItem(gid, label, ml);
        renderSettings();
        scheduleAutoSync();
        showToast('容量を追加しました。', 'ok');
      });
    });
  }

  function openEditUnitModal(unit) {
    const isBase = unit.id === 'unit_ml';
    const wrap = document.createElement('div');
    wrap.className = 'form-stack';
    wrap.innerHTML = ''
      + '<label class="field-label"><span>単位名</span><input type="text" id="modal-unit-name" class="text-input"></label>'
      + '<label class="field-label"><span>1単位あたり (ml)</span><input type="number" id="modal-unit-ml" class="text-input" min="0.1" max="10000" step="0.1" inputmode="decimal"' + (isBase ? ' disabled' : '') + '></label>';
    wrap.querySelector('#modal-unit-name').value = unit.name;
    wrap.querySelector('#modal-unit-ml').value = formatNumberTrim(unit.mlPerUnit);

    openModal({
      title: '単位を編集',
      body: wrap,
      actions: [
        { label: 'キャンセル', className: 'btn-secondary' },
        {
          label: '保存',
          className: 'btn-primary',
          onClick: function () {
            const name = wrap.querySelector('#modal-unit-name').value.trim();
            const mlPerUnit = isBase ? 1 : Number(wrap.querySelector('#modal-unit-ml').value);
            if (!name || !Number.isFinite(mlPerUnit) || mlPerUnit <= 0) {
              showToast('入力値を確認してください。', 'error');
              return;
            }
            store.updateVolumeUnit(unit.id, name, mlPerUnit);
            renderSettings();
            scheduleAutoSync();
            showToast('更新しました。', 'ok');
          }
        }
      ]
    });
  }

  function openEditDrinkModal(dt) {
    const wrap = document.createElement('div');
    wrap.className = 'form-stack';
    const options = store.data.volumeGroups.map(function (g) {
      return '<option value="' + escapeHtml(g.id) + '"' + (g.id === dt.volumeGroupId ? ' selected' : '') + '>' + escapeHtml(g.name) + '</option>';
    }).join('');
    wrap.innerHTML = ''
      + '<label class="field-label"><span>酒種名</span><input type="text" id="modal-dt-name" class="text-input"></label>'
      + '<label class="field-label"><span>既定度数 (%)</span><input type="number" id="modal-dt-abv" class="text-input" min="0" max="96" step="0.1" inputmode="decimal"></label>'
      + '<label class="field-label"><span>容量グループ</span><select id="modal-dt-grp" class="select-input">' + options + '</select></label>';
    wrap.querySelector('#modal-dt-name').value = dt.name;
    wrap.querySelector('#modal-dt-abv').value = formatGrams(dt.defaultAbv);

    openModal({
      title: '酒種を編集',
      body: wrap,
      actions: [
        { label: 'キャンセル', className: 'btn-secondary' },
        {
          label: '保存',
          className: 'btn-primary',
          onClick: function () {
            const name = wrap.querySelector('#modal-dt-name').value.trim();
            const abv = Number(wrap.querySelector('#modal-dt-abv').value);
            const grpId = wrap.querySelector('#modal-dt-grp').value;
            if (!name || !Number.isFinite(abv) || abv < 0) {
              showToast('入力値を確認してください。', 'error');
              return;
            }
            store.updateDrinkType(dt.id, { name: name, defaultAbv: abv, volumeGroupId: grpId });
            renderSettings();
            scheduleAutoSync();
            showToast('更新しました。', 'ok');
          }
        }
      ]
    });
  }

  function downloadBlob(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function renderAll() {
    renderSyncStatus();
    renderCalendar();
    if (state.activeTab === 'notes') renderNotes();
    if (state.activeTab === 'settings') renderSettings();
    if (state.entry.isOpen) renderEntrySheet();
  }

  // =========================================================================
  // イベント配線
  // =========================================================================

  function bindEvents() {
    // タブ
    document.querySelectorAll('.nav-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchTab(btn.getAttribute('data-tab'));
      });
    });

    $('sync-status-btn').addEventListener('click', function () {
      switchTab('settings');
    });

    // カレンダー
    $('cal-prev-btn').addEventListener('click', function () {
      state.viewMonth -= 1;
      if (state.viewMonth < 0) {
        state.viewMonth = 11;
        state.viewYear -= 1;
      }
      renderCalendar();
    });

    $('cal-next-btn').addEventListener('click', function () {
      state.viewMonth += 1;
      if (state.viewMonth > 11) {
        state.viewMonth = 0;
        state.viewYear += 1;
      }
      renderCalendar();
    });

    $('cal-today-btn').addEventListener('click', function () {
      const now = new Date();
      state.viewYear = now.getFullYear();
      state.viewMonth = now.getMonth();
      renderCalendar();
    });

    // 入力シート
    $('entry-close-btn').addEventListener('click', closeEntrySheet);
    $('entry-toggle-rest-btn').addEventListener('click', handleToggleRestDayInEntry);
    $('entry-drink-expand-btn').addEventListener('click', function () {
      state.entry.drinksExpanded = !state.entry.drinksExpanded;
      applyDrinkChipsCollapse();
    });
    $('entry-volume-expand-btn').addEventListener('click', function () {
      state.entry.volumesExpanded = !state.entry.volumesExpanded;
      renderEntrySheet();
    });
    $('entry-custom-drink-name').addEventListener('input', function () {
      state.entry.customDrink.name = $('entry-custom-drink-name').value;
      const otherSpan = $('entry-drink-chips').querySelector('[data-drink-id="' + CUSTOM_DRINK_ID + '"] span');
      if (otherSpan) {
        const nm = state.entry.customDrink.name.trim();
        otherSpan.textContent = nm ? 'その他: ' + nm : 'その他';
      }
      applyDrinkChipsCollapse();
      renderEntryFooter();
    });

    $('entry-abv-toggle-btn').addEventListener('click', function () {
      state.entry.abvPanelOpen = !state.entry.abvPanelOpen;
      renderEntrySheet();
    });

    $('entry-abv-input').addEventListener('input', function () {
      const dt = getActiveDrinkType();
      if (!dt) return;
      const val = Number($('entry-abv-input').value);
      if (!Number.isFinite(val) || val < 0 || val > 96) return;
      const nextAbv = round1(val);
      // 入力中の度数変更前に、変更前度数の銘柄・メモを保存する
      syncDraftTextInputs();
      state.entry.activeAbvByDrink[dt.id] = nextAbv;
      if (dt.id === CUSTOM_DRINK_ID && getDraftTotalQty(CUSTOM_DRINK_ID) === 0) {
        state.entry.customDrink.defaultAbv = nextAbv;
      }
      renderEntrySheet();
    });

    $('entry-abv-reset-btn').addEventListener('click', function () {
      const dt = getActiveDrinkType();
      if (!dt || dt.id === CUSTOM_DRINK_ID) return;
      syncDraftTextInputs();
      state.entry.activeAbvByDrink[dt.id] = round1(dt.defaultAbv);
      renderEntrySheet();
    });

    $('custom-volume-amount').addEventListener('input', updateCustomVolumePreview);
    $('custom-volume-unit').addEventListener('change', function () {
      state.entry.customUnitId = $('custom-volume-unit').value;
      updateCustomVolumePreview();
    });
    $('custom-qty-minus').addEventListener('click', function () {
      state.entry.customQty = Math.max(1, state.entry.customQty - 1);
      $('custom-qty-value').textContent = String(state.entry.customQty);
    });
    $('custom-qty-plus').addEventListener('click', function () {
      state.entry.customQty = Math.min(99, state.entry.customQty + 1);
      $('custom-qty-value').textContent = String(state.entry.customQty);
    });
    $('custom-volume-add-btn').addEventListener('click', handleAddCustomVolume);

    const toggleMemoPanel = function () {
      syncDraftTextInputs();
      state.entry.memoPanelOpen = !state.entry.memoPanelOpen;
      renderMemoHeader();
    };
    $('entry-memo-bar').addEventListener('click', function (e) {
      if (e.target.closest('#entry-memo-toggle-btn')) return;
      toggleMemoPanel();
    });
    $('entry-memo-bar').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleMemoPanel();
      }
    });
    $('entry-memo-toggle-btn').addEventListener('click', function (e) {
      e.stopPropagation();
      toggleMemoPanel();
    });

    $('entry-brand-input').addEventListener('input', function () {
      syncDraftTextInputs();
      renderMemoHeader();
      renderEntryFooter();
    });
    $('entry-note-input').addEventListener('input', function () {
      syncDraftTextInputs();
      renderMemoHeader();
      renderEntryFooter();
    });
    $('entry-stage-btn').addEventListener('click', stageCurrentDrinkDraft);
    $('entry-clear-extra-btn').addEventListener('click', function () {
      state.entry.extraItems = [];
      renderEntrySheet();
    });
    $('entry-submit-btn').addEventListener('click', handleSubmitEntry);

    // 銘柄メモ検索
    $('notes-search').addEventListener('input', function () {
      state.notesQuery = $('notes-search').value;
      renderNotes();
    });
    $('notes-search-clear').addEventListener('click', function () {
      state.notesQuery = '';
      $('notes-search').value = '';
      renderNotes();
    });

    // 設定: GAS同期
    $('gas-token-toggle').addEventListener('click', function () {
      const input = $('gas-token-input');
      const isPassword = input.type === 'password';
      input.type = isPassword ? 'text' : 'password';
      $('gas-token-toggle').textContent = isPassword ? '隠す' : '表示';
    });

    $('gas-config-form').addEventListener('submit', function (e) {
      e.preventDefault();
      syncConfig = {
        gasUrl: $('gas-url-input').value.trim(),
        token: $('gas-token-input').value.trim(),
        autoSync: $('gas-autosync-toggle').checked,
        lastSyncedAt: syncConfig.lastSyncedAt || ''
      };
      LocalStorageAdapter.saveSyncConfig(syncConfig);
      state.syncError = '';
      state.syncState = syncConfig.gasUrl && syncConfig.token ? 'idle' : 'unconfigured';
      renderSyncStatus();
      showToast('接続設定を保存しました。', 'ok');
    });

    $('gas-autosync-toggle').addEventListener('change', function () {
      syncConfig.autoSync = $('gas-autosync-toggle').checked;
      LocalStorageAdapter.saveSyncConfig(syncConfig);
    });

    $('gas-clear-config-btn').addEventListener('click', async function () {
      const ok = await confirmDialog('同期設定を解除', '保存されているGAS URLとトークンをこの端末から削除しますか？', '解除する', 'btn-danger');
      if (!ok) return;
      LocalStorageAdapter.clearSyncConfig();
      syncConfig = { gasUrl: '', token: '', autoSync: false, lastSyncedAt: '' };
      state.syncError = '';
      renderSettings();
      showToast('同期設定を解除しました。', 'ok');
    });

    $('sync-ping-btn').addEventListener('click', pingDrive);
    $('sync-pull-btn').addEventListener('click', pullFromDrive);
    $('sync-push-btn').addEventListener('click', function () {
      pushToDrive({ backup: false });
    });
    $('sync-backup-btn').addEventListener('click', function () {
      pushToDrive({ backup: true });
    });

    // 設定: 目標・表示
    $('setting-target-save-btn').addEventListener('click', function () {
      const val = Number($('setting-weekly-target').value);
      if (!Number.isFinite(val) || val < 10) {
        showToast('目標値は10g以上で入力してください。', 'error');
        return;
      }
      store.updateSettings({ weeklyTargetG: val });
      renderCalendar();
      scheduleAutoSync();
      showToast('目標値を保存しました。', 'ok');
    });

    $('setting-sort-freq').addEventListener('change', function () {
      store.updateSettings({ sortByFrequency: $('setting-sort-freq').checked });
      scheduleAutoSync();
      showToast('ソート設定を保存しました。', 'ok');
    });

    // 設定: 酒種・グループ追加
    $('add-drink-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const name = $('new-drink-name').value.trim();
      const abv = Number($('new-drink-abv').value);
      const grpId = $('new-drink-group').value;
      if (!name || !Number.isFinite(abv) || abv < 0) {
        showToast('酒種名と度数を正しく入力してください。', 'error');
        return;
      }
      store.addDrinkType(name, abv, grpId);
      $('new-drink-name').value = '';
      $('new-drink-abv').value = '5.0';
      renderSettings();
      scheduleAutoSync();
      showToast('酒種を追加しました。', 'ok');
    });

    $('add-group-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const name = $('new-group-name').value.trim();
      if (!name) return;
      store.addVolumeGroup(name);
      $('new-group-name').value = '';
      renderSettings();
      scheduleAutoSync();
      showToast('容量グループを追加しました。', 'ok');
    });

    $('add-unit-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const name = $('new-unit-name').value.trim();
      const mlPerUnit = Number($('new-unit-ml').value);
      if (!name || !Number.isFinite(mlPerUnit) || mlPerUnit <= 0) {
        showToast('単位名とml換算値を正しく入力してください。', 'error');
        return;
      }
      store.addVolumeUnit(name, mlPerUnit);
      $('new-unit-name').value = '';
      $('new-unit-ml').value = '';
      renderSettings();
      scheduleAutoSync();
      showToast('単位を追加しました。', 'ok');
    });

    window.addEventListener('resize', function () {
      if (state.entry.isOpen) {
        applyDrinkChipsCollapse();
      }
    });

    // 入出力
    $('export-json-btn').addEventListener('click', function () {
      const filename = 'drink_log_' + getTodayStr() + '.json';
      downloadBlob(JSON.stringify(store.data, null, 2), filename, 'application/json;charset=utf-8');
      showToast('JSONを書き出しました。', 'ok');
    });

    $('export-csv-btn').addEventListener('click', function () {
      const filename = 'drink_log_' + getTodayStr() + '.csv';
      downloadBlob(buildCsv(store.data), filename, 'text/csv;charset=utf-8');
      showToast('CSVを書き出しました。', 'ok');
    });

    $('import-json-btn').addEventListener('click', function () {
      $('import-json-file').value = '';
      $('import-json-file').click();
    });

    $('import-json-file').addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async function () {
        let parsed;
        try {
          parsed = JSON.parse(String(reader.result || ''));
        } catch (_err) {
          showToast('JSONの形式が不正です。', 'error');
          return;
        }
        const err = validateImportedData(parsed);
        if (err) {
          showToast(err, 'error');
          return;
        }
        const ok = await confirmDialog(
          'JSONを読み込みますか？',
          'ログ ' + parsed.logs.length + '件 / 休肝日 ' + parsed.restDays.length + '日 のデータで現在のローカルデータを置き換えます。',
          '読み込む',
          'btn-danger'
        );
        if (!ok) return;
        store.replaceData(parsed, false);
        renderAll();
        scheduleAutoSync();
        showToast('JSONを読み込みました。', 'ok');
      };
      reader.readAsText(file, 'UTF-8');
    });

    $('reset-data-btn').addEventListener('click', async function () {
      const ok = await confirmDialog(
        'データを初期化しますか？',
        'この端末の飲酒ログ・休肝日・マスタをすべて初期状態に戻します（同期設定は残ります）。',
        '初期化する',
        'btn-danger'
      );
      if (!ok) return;
      store.replaceData(createDefaultData(), false);
      renderAll();
      showToast('ローカルデータを初期化しました。', 'ok');
    });

    // モーダル背景タップで閉じる
    $('modal-overlay').addEventListener('click', function (e) {
      if (e.target === $('modal-overlay')) closeModal();
    });
  }

  // 初期化（常にカレンダー画面を開く）
  bindEvents();
  renderSyncStatus();
  switchTab('calendar');
})();
