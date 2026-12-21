(function (root) {
  const RG = (root.RG = root.RG || {});

  // 全局常量与硬上限
  const CONSTANTS = {
    MAX_DEPTH_DEFAULT: 3,
    MAX_DEPTH_CAP: 7,
    MAX_TARGETS_DEFAULT: 5,
    MAX_TARGETS_CAP: 12,
    MIN_ICD: 0.05,
    FORM_POOL_LIMIT: 2,
    RESONANCE_LIMIT: 2,
    MAIN_FAMILIAR_CAP: 10,
    MICRO_FAMILIAR_CAP: 30,
    CHAIN_LIMIT_DEFAULT: 5,
    CHAIN_LIMIT_EXTENDED: 7,
    MULT_SUM_CAP: 2.0,
    STAT_CAPS: {
      critChance: 1.0,
      dodge: 0.75,
      damageReduction: 0.80,
      armorPen: 1.0,
      execute: 0.75,
      lifeSteal: 0.30,
      luck: 20,
      inherit: 1.0,
      elemInherit: 1.0,
      minRateMult: 0.20
    }
  };

  // 8 元素基础表
  const ELEMENTS = {
    fire: { id: 'fire', name: '火', color: '#ff6b35', baseCoef: 0.15, duration: 3, isDot: true, status: '燃烧' },
    ice: { id: 'ice', name: '冰', color: '#66d9ff', baseCoef: 0.08, duration: 2, isDot: false, status: '减速' },
    poison: { id: 'poison', name: '毒', color: '#6ee755', baseCoef: 0.12, duration: 4, isDot: true, status: '毒素' },
    shock: { id: 'shock', name: '电', color: '#ffd93d', baseCoef: 0.20, duration: 1.5, isDot: false, status: '感电' },
    bleed: { id: 'bleed', name: '血', color: '#e63946', baseCoef: 0.10, duration: 3, isDot: true, status: '流血' },
    armor_break: { id: 'armor_break', name: '破甲', color: '#c9a227', baseCoef: 0.10, duration: 4, isDot: false, status: '破甲' },
    weak: { id: 'weak', name: '虚弱', color: '#a882dd', baseCoef: 0.10, duration: 4, isDot: false, status: '虚弱' },
    mark: { id: 'mark', name: '标记', color: '#ff85c0', baseCoef: 0, duration: 4, isDot: false, status: '标记' }
  };
  const ELEMENT_ORDER = ['fire', 'ice', 'poison', 'shock', 'bleed', 'armor_break', 'weak', 'mark'];

  // 28 格无序元素反应（key 按字母排序）
  const REACTIONS = {
    'armor_break+bleed': { id: 'armor_break+bleed', name: '血甲', baseCoef: 0.45, applyState: '流血', bonusState: '破甲', bonusPct: 0.20, tag: 'bleed_armor' },
    'armor_break+fire': { id: 'armor_break+fire', name: '熔甲', baseCoef: 0.45, applyState: '熔甲', bonusState: '燃烧', bonusPct: 0.20, tag: 'melt_armor' },
    'armor_break+ice': { id: 'armor_break+ice', name: '脆甲', baseCoef: 0.50, applyState: '减速', bonusState: '破甲', bonusPct: 0.20, tag: 'brittle' },
    'armor_break+mark': { id: 'armor_break+mark', name: '甲标', baseCoef: 0.40, applyState: '破甲', bonusState: '标记', bonusPct: 0.20, tag: 'armor_mark' },
    'armor_break+poison': { id: 'armor_break+poison', name: '蚀甲', baseCoef: 0.45, applyState: '毒素', bonusState: '破甲', bonusPct: 0.20, tag: 'corrode' },
    'armor_break+shock': { id: 'armor_break+shock', name: '电甲', baseCoef: 0.45, applyState: '感电', bonusState: '破甲', bonusPct: 0.20, tag: 'shock_armor' },
    'armor_break+weak': { id: 'armor_break+weak', name: '破弱', baseCoef: 0.45, applyState: '破甲', bonusState: '虚弱', bonusPct: 0.20, tag: 'armor_weak' },
    'bleed+fire': { id: 'bleed+fire', name: '灼血', baseCoef: 0.50, applyState: '灼烧', bonusState: '流血', bonusPct: 0.20, tag: 'burn_bleed' },
    'bleed+ice': { id: 'bleed+ice', name: '冻血', baseCoef: 0.50, applyState: '减速', bonusState: '流血', bonusPct: 0.20, tag: 'freeze_bleed' },
    'bleed+mark': { id: 'bleed+mark', name: '血标', baseCoef: 0.50, applyState: '流血', bonusState: '标记', bonusPct: 0.20, tag: 'bleed_mark' },
    'bleed+poison': { id: 'bleed+poison', name: '血毒', baseCoef: 0.50, applyState: '毒素', bonusState: '流血', bonusPct: 0.20, tag: 'bleed_poison' },
    'bleed+shock': { id: 'bleed+shock', name: '血电', baseCoef: 0.50, applyState: '感电', bonusState: '流血', bonusPct: 0.20, tag: 'bleed_shock' },
    'bleed+weak': { id: 'bleed+weak', name: '血弱', baseCoef: 0.40, applyState: '流血', bonusState: '虚弱', bonusPct: 0.20, tag: 'bleed_weak' },
    'fire+ice': { id: 'fire+ice', name: '融化', baseCoef: 2.0, applyState: '易伤', bonusState: '减速', bonusPct: 0.20, tag: 'melt' },
    'fire+mark': { id: 'fire+mark', name: '火标', baseCoef: 0.50, applyState: '燃烧', bonusState: '标记', bonusPct: 0.20, tag: 'burn_mark' },
    'fire+poison': { id: 'fire+poison', name: '爆燃', baseCoef: 0.5, applyState: '燃烧', bonusState: '易伤', bonusPct: 0.25, tag: 'explosive' },
    'fire+shock': { id: 'fire+shock', name: '过载', baseCoef: 0.8, applyState: '过载', bonusState: '燃烧', bonusPct: 0.25, tag: 'overload' },
    'fire+weak': { id: 'fire+weak', name: '灼弱', baseCoef: 0.45, applyState: '灼烧', bonusState: '虚弱', bonusPct: 0.20, tag: 'burn_weak' },
    'ice+mark': { id: 'ice+mark', name: '冰标', baseCoef: 0.45, applyState: '减速', bonusState: '标记', bonusPct: 0.20, tag: 'freeze_mark' },
    'ice+poison': { id: 'ice+poison', name: '腐冰', baseCoef: 1.0, applyState: '减速', bonusState: '易伤', bonusPct: 0.30, tag: 'rot_ice' },
    'ice+shock': { id: 'ice+shock', name: '导电', baseCoef: 1.0, applyState: '导电', bonusState: '减速', bonusPct: 0.20, tag: 'conduct' },
    'ice+weak': { id: 'ice+weak', name: '冻弱', baseCoef: 0.40, applyState: '减速', bonusState: '虚弱', bonusPct: 0.20, tag: 'freeze_weak' },
    'mark+poison': { id: 'mark+poison', name: '毒标', baseCoef: 0.55, applyState: '毒素', bonusState: '标记', bonusPct: 0.20, tag: 'poison_mark' },
    'mark+shock': { id: 'mark+shock', name: '电标', baseCoef: 0.45, applyState: '感电', bonusState: '标记', bonusPct: 0.20, tag: 'shock_mark' },
    'mark+weak': { id: 'mark+weak', name: '弱标', baseCoef: 0.40, applyState: '虚弱', bonusState: '标记', bonusPct: 0.20, tag: 'weak_mark' },
    'poison+shock': { id: 'poison+shock', name: '电毒', baseCoef: 0.7, applyState: '感电毒', bonusState: '减速', bonusPct: 0.20, tag: 'shock_poison' },
    'poison+weak': { id: 'poison+weak', name: '弱毒', baseCoef: 0.45, applyState: '毒素', bonusState: '虚弱', bonusPct: 0.20, tag: 'weak_poison' },
    'shock+weak': { id: 'shock+weak', name: '电弱', baseCoef: 0.50, applyState: '感电', bonusState: '虚弱', bonusPct: 0.20, tag: 'shock_weak' }
  };

  function lookupReaction(a, b) {
    if (!a || !b) return null;
    const key = a < b ? a + '+' + b : b + '+' + a;
    return REACTIONS[key] || null;
  }

  // 集合终态
  const COLLECTION_FINALS = {
    'fire+ice+poison': {
      id: 'fire+ice+poison', name: '三重灾变', elements: ['fire', 'ice', 'poison'],
      reactionMult: 1.2, rangeMult: 1.3, desc: '所有反应总伤害 ×1.2，范围 ×1.3'
    },
    'fire+ice+shock': {
      id: 'fire+ice+shock', name: '雷暴融冰', elements: ['fire', 'ice', 'shock'],
      freezeTimeMult: 1.5, conductRangeMult: 1.3, desc: '冻结时间 +50%，导电范围 +30%'
    },
    'fire+poison+shock': {
      id: 'fire+poison+shock', name: '剧毒过载', elements: ['fire', 'poison', 'shock'],
      shockChainAdd: 2, explosiveRangeMult: 1.3, desc: '感电连锁 +2，爆燃范围 +30%'
    },
    'ice+poison+shock': {
      id: 'ice+poison+shock', name: '寒霜导电', elements: ['ice', 'poison', 'shock'],
      slowBonus: 0.3, poisonDurationMult: 1.5, desc: '减速 +30%，毒效果持续 +50%'
    },
    'fire+ice+poison+shock': {
      id: 'fire+ice+poison+shock', name: '元素风暴', elements: ['fire', 'ice', 'poison', 'shock'],
      reactionMult: 1.2, rangeMult: 1.3, freezeTimeMult: 1.5, conductRangeMult: 1.3,
      shockChainAdd: 2, explosiveRangeMult: 1.3, slowBonus: 0.3, poisonDurationMult: 1.5,
      screenBurst: true, desc: '上述全部 + 全屏一次元素爆发（每上下文一次）'
    },
    other: {
      id: 'other', name: '通用终态', elements: [],
      reactionMult: 1.15, desc: '元素伤害 +15%（所有反应 ×1.15）'
    }
  };

  // 15 条顺序终态
  const SEQ_FINALS = {
    'fire-ice-poison': { id: 'fire-ice-poison', seq: ['fire', 'ice', 'poison'], name: '冰火两重天', targetTag: 'rot_ice', mult: 1.5, rangeBonus: 0, desc: '腐冰伤害 ×1.5' },
    'poison-ice-fire': { id: 'poison-ice-fire', seq: ['poison', 'ice', 'fire'], name: '毒冰封火', targetTag: 'melt', mult: 1.5, rangeBonus: 0, desc: '融化火伤 ×1.5' },
    'fire-poison-ice': { id: 'fire-poison-ice', seq: ['fire', 'poison', 'ice'], name: '爆燃寒霜', targetTag: 'rot_ice', mult: 1.0, rangeBonus: 0.5, desc: '腐冰范围 +50%' },
    'ice-fire-poison': { id: 'ice-fire-poison', seq: ['ice', 'fire', 'poison'], name: '冰融毒爆', targetTag: 'explosive', mult: 1.5, rangeBonus: 0, desc: '爆燃伤害 ×1.5' },
    'shock-fire-ice': { id: 'shock-fire-ice', seq: ['shock', 'fire', 'ice'], name: '雷火融冰', targetTag: 'melt', mult: 1.5, rangeBonus: 0, desc: '融化伤害 ×1.5' },
    'ice-shock-fire': { id: 'ice-shock-fire', seq: ['ice', 'shock', 'fire'], name: '冰导雷火', targetTag: 'overload', mult: 1.5, rangeBonus: 0, desc: '过载伤害 ×1.5' },
    'poison-shock-fire': { id: 'poison-shock-fire', seq: ['poison', 'shock', 'fire'], name: '毒电爆燃', targetTag: 'explosive', mult: 1.5, rangeBonus: 0, desc: '爆燃伤害 ×1.5' },
    'fire-shock-poison': { id: 'fire-shock-poison', seq: ['fire', 'shock', 'poison'], name: '火电毒爆', targetTag: 'shock_poison', mult: 1.5, rangeBonus: 0, desc: '电毒伤害 ×1.5' },
    'bleed-fire-poison': { id: 'bleed-fire-poison', seq: ['bleed', 'fire', 'poison'], name: '血火毒爆', targetTag: 'explosive', mult: 1.5, rangeBonus: 0, desc: '爆燃伤害 ×1.5' },
    'fire-bleed-poison': { id: 'fire-bleed-poison', seq: ['fire', 'bleed', 'poison'], name: '火血毒爆', targetTag: 'bleed_poison', mult: 1.5, rangeBonus: 0, desc: '血毒伤害 ×1.5' },
    'ice-bleed-shock': { id: 'ice-bleed-shock', seq: ['ice', 'bleed', 'shock'], name: '冰血电导', targetTag: 'bleed_shock', mult: 1.5, rangeBonus: 0, desc: '血电伤害 ×1.5' },
    'shock-ice-bleed': { id: 'shock-ice-bleed', seq: ['shock', 'ice', 'bleed'], name: '电冰血冻', targetTag: 'freeze_bleed', mult: 1.5, rangeBonus: 0, desc: '冻血伤害 ×1.5' },
    'armor_break-fire-poison': { id: 'armor_break-fire-poison', seq: ['armor_break', 'fire', 'poison'], name: '甲火毒爆', targetTag: 'explosive', mult: 1.5, rangeBonus: 0, desc: '爆燃伤害 ×1.5' },
    'fire-armor_break-poison': { id: 'fire-armor_break-poison', seq: ['fire', 'armor_break', 'poison'], name: '火甲毒蚀', targetTag: 'corrode', mult: 1.5, rangeBonus: 0, desc: '蚀甲效果 ×1.5' },
    'weak-ice-shock': { id: 'weak-ice-shock', seq: ['weak', 'ice', 'shock'], name: '弱冰电导', targetTag: 'conduct', mult: 1.0, rangeBonus: 0.5, desc: '导电范围 +50%' }
  };

  // 12 触发器（自带最小效果）
  const TRIGGERS = {
    T_hit: { id: 'T_hit', name: '命中', event: 'on_hit', baseIcd: 0.30, weight: 1.0, decay: 0.4, exhaust: false, tags: ['onHit'], dmgAdd: 0.03 },
    T_crit: { id: 'T_crit', name: '暴击', event: 'on_crit', baseIcd: 0.30, weight: 0.8, decay: 0.4, exhaust: false, tags: ['onHit', 'crit'], critChance: 0.05 },
    T_kill: { id: 'T_kill', name: '击杀', event: 'on_kill', baseIcd: 0.15, weight: 0.9, decay: 0.4, exhaust: false, tags: ['onHit'], dmgAdd: 0.04 },
    T_hurt: { id: 'T_hurt', name: '受击', event: 'on_hurt', baseIcd: 0.30, weight: 0.8, decay: 0.4, exhaust: false, tags: ['onHit', 'defense'], dr: 0.04 },
    T_dodge: { id: 'T_dodge', name: '闪避', event: 'on_dodge', baseIcd: 0.30, weight: 0.6, decay: 0.4, exhaust: false, tags: ['onHit'], dodge: 0.05 },
    T_familiar_death: { id: 'T_familiar_death', name: '主跟班死亡', event: 'on_familiar_death', baseIcd: 0.50, weight: 0.6, decay: 0.4, exhaust: false, tags: ['familiar'], familiarDmgMult: 0.10 },
    T_room_enter: { id: 'T_room_enter', name: '进房', event: 'on_room_enter', baseIcd: 0, weight: 0.7, decay: 1.0, exhaust: true, tags: [], maxHp: 6 },
    T_active_use: { id: 'T_active_use', name: '使用主动', event: 'on_active_use', baseIcd: 0, weight: 0.6, decay: 0.4, exhaust: false, tags: ['active'], fireRateAdd: 0.04 },
    T_element_combo: { id: 'T_element_combo', name: '元素反应', event: 'on_element_combo', baseIcd: 0.50, weight: 0.5, decay: 1.0, exhaust: true, tags: ['element'], elemPowerAdd: 0.10 },
    T_summon: { id: 'T_summon', name: '召唤生成', event: 'on_summon', baseIcd: 0.30, weight: 0.5, decay: 0.4, exhaust: false, tags: ['familiar'], familiarDmgMult: 0.08 },
    T_consecutive: { id: 'T_consecutive', name: '连续命中', event: 'on_hit', baseIcd: 0.50, weight: 0.6, decay: 1.0, exhaust: true, tags: ['onHit'], fireRateAdd: 0.03, cond: 'consecutive5' },
    T_low_hp: { id: 'T_low_hp', name: '低血', event: '*', baseIcd: 0.50, weight: 0.6, decay: 1.0, exhaust: true, tags: [], dr: 0.04, cond: 'lowHp40' }
  };
  const PITY_TRIGGERS = ['T_low_hp', 'T_dodge', 'T_familiar_death', 'T_crit', 'T_summon', 'T_active_use'];
  const SPARSE_TRIGGERS = ['T_low_hp', 'T_dodge', 'T_familiar_death', 'T_hurt'];

  // 11 目标选择器（legalEvents=null 表示全部事件）
  const SELECTORS = {
    S_self: { id: 'S_self', name: '自身', legalEvents: null, tags: [] },
    S_hit_target: { id: 'S_hit_target', name: '事件目标', legalEvents: ['on_hit', 'on_crit', 'on_hurt', 'on_dodge', 'on_kill', 'on_element_combo'], tags: [] },
    S_nearby: { id: 'S_nearby', name: '附近敌人', legalEvents: ['on_hit', 'on_crit', 'on_kill', 'on_hurt', 'on_dodge', 'on_room_enter', 'on_summon'], tags: ['aoe'], radius: 3 },
    S_chain: { id: 'S_chain', name: '链式', legalEvents: ['on_hit', 'on_crit', 'on_element_combo'], tags: ['chain'], depth: 1 },
    S_all_screen: { id: 'S_all_screen', name: '全屏', legalEvents: null, tags: ['aoe'] },
    S_familiars: { id: 'S_familiars', name: '跟班', legalEvents: null, tags: ['familiar'] },
    S_micro: { id: 'S_micro', name: '微型体', legalEvents: null, tags: ['familiar'] },
    S_death_pos: { id: 'S_death_pos', name: '死亡位置', legalEvents: ['on_kill'], tags: [] },
    S_random_debuff: { id: 'S_random_debuff', name: '随机 debuff 目标', legalEvents: null, tags: [] },
    S_projectile: { id: 'S_projectile', name: '投射物自身', legalEvents: ['on_hit', 'on_crit'], tags: ['projectile'] },
    S_wall: { id: 'S_wall', name: '墙面', legalEvents: [], tags: ['bounce'] }
  };

  // 13 效果原子
  const EFFECTS = {
    E_damage: { id: 'E_damage', name: '伤害', selector: 'S_hit_target', appTags: [], icdMult: 1, weight: 1.0, decay: 0.4, exhaust: true, tags: [], maxCopies: 1 },
    E_heal: { id: 'E_heal', name: '治疗', selector: 'S_self', appTags: [], icdMult: 4, weight: 0.7, decay: 0.4, exhaust: true, tags: [], maxCopies: 1 },
    E_shield: { id: 'E_shield', name: '护盾', selector: 'S_self', appTags: [], icdMult: 4, weight: 0.7, decay: 0.4, exhaust: true, tags: ['defense'], maxCopies: 1 },
    E_apply_state: { id: 'E_apply_state', name: '施加元素', selector: 'S_hit_target', appTags: [], icdMult: 1, weight: 1.0, decay: 0.4, exhaust: false, tags: ['element', 'dot'], maxCopies: 99, elementChoice: true },
    E_spawn: { id: 'E_spawn', name: '生成实体', selector: 'S_self', appTags: [], icdMult: 8, weight: 0.8, decay: 0.4, exhaust: false, tags: ['familiar', 'spawn'], maxCopies: 99, spawnChoice: true },
    E_explode: { id: 'E_explode', name: '爆炸', selector: 'S_nearby', appTags: [], icdMult: 1, weight: 0.8, decay: 0.4, exhaust: false, tags: ['aoe'], maxCopies: 2 },
    E_bounce: { id: 'E_bounce', name: '弹跳', selector: 'S_chain', appTags: ['projectile'], icdMult: 1, weight: 0.6, decay: 0.4, exhaust: false, tags: ['bounce', 'projectile'], maxCopies: 2 },
    E_pierce: { id: 'E_pierce', name: '穿透', selector: 'S_projectile', appTags: ['projectile'], icdMult: 1, weight: 0.7, decay: 0.4, exhaust: true, tags: ['pierce', 'projectile'], maxCopies: 1 },
    E_split: { id: 'E_split', name: '分裂', selector: 'S_nearby', appTags: ['projectile'], icdMult: 1, weight: 0.5, decay: 0.4, exhaust: false, tags: ['split', 'projectile'], maxCopies: 2 },
    E_return: { id: 'E_return', name: '回旋', selector: 'S_projectile', appTags: ['projectile'], icdMult: 1, weight: 0.6, decay: 0.4, exhaust: true, tags: ['return', 'projectile'], maxCopies: 1 },
    E_taunt: { id: 'E_taunt', name: '嘲讽', selector: 'S_nearby', appTags: ['familiar', 'defense'], icdMult: 4, weight: 0.4, decay: 0.4, exhaust: true, tags: ['familiar', 'defense', 'control'], maxCopies: 1 },
    E_block: { id: 'E_block', name: '阻挡', selector: 'S_self', appTags: ['familiar', 'defense'], icdMult: 4, weight: 0.5, decay: 0.4, exhaust: true, tags: ['familiar', 'defense'], maxCopies: 1 },
    E_trigger: { id: 'E_trigger', name: '触发一次', selector: 'S_self', appTags: [], icdMult: 2, weight: 0.85, decay: 1.0, exhaust: true, tags: [], maxCopies: 1, targetComboChoice: true }
  };

  // 9 修饰器（统一 decay .4 / 不耗尽）
  const MODIFIERS = {
    M_range: { id: 'M_range', name: '范围扩大', appTags: ['aoe'], tags: ['aoe'], weight: 0.8, decay: 0.4, exhaust: false, desc: '该组合的可变半径 ×1.2' },
    M_extra_target: { id: 'M_extra_target', name: '额外目标', appTags: [], tags: [], weight: 0.7, decay: 0.4, exhaust: false, desc: '该组合目标上限 +1（硬上限 12）' },
    M_damage_up: { id: 'M_damage_up', name: '伤害提高', appTags: [], tags: [], weight: 1.0, decay: 0.4, exhaust: false, desc: '该组合伤害 ×1.15' },
    M_cooldown_down: { id: 'M_cooldown_down', name: '冷却缩短', appTags: [], tags: [], weight: 0.8, decay: 0.4, exhaust: false, desc: '该组合 ICD ×0.9（下限 0.05s）' },
    M_chance_up: { id: 'M_chance_up', name: '额外结算提高', appTags: [], tags: [], weight: 0.8, decay: 0.4, exhaust: false, desc: '该组合额外结算概率 +10 个百分点' },
    M_duration_up: { id: 'M_duration_up', name: '持续延长', appTags: ['element', 'dot', 'trail'], tags: ['dot'], weight: 0.7, decay: 0.4, exhaust: false, desc: '该组合的元素/状态持续时间 +30%' },
    M_value_up: { id: 'M_value_up', name: '效果强度提高', appTags: ['element'], tags: ['element'], weight: 1.0, decay: 0.4, exhaust: false, desc: '该组合的元素效果强度 +10%' },
    M_chain_depth: { id: 'M_chain_depth', name: '链深 +1', appTags: ['chain'], tags: ['chain'], weight: 0.5, decay: 0.4, exhaust: false, desc: '该组合产生的子事件最大深度 +1（硬上限 7）' },
    M_double_trigger: { id: 'M_double_trigger', name: '延迟回响', appTags: [], tags: [], weight: 0.6, decay: 0.4, exhaust: false, desc: '结算 1.0 秒后对原目标再回响结算一次（70% 强度）' }
  };

  // 整体池（含 pools 数组）
  const OVERALL_ITEMS = {
    // 8 元素附魔
    fire_attach: { id: 'fire_attach', name: '火附魔', desc: '每次命中附加火效果', element: 'fire', pools: ['element'], tags: ['fire'], weight: 1.0, decay: 1.0, exhaust: true },
    ice_attach: { id: 'ice_attach', name: '冰附魔', desc: '每次命中附加冰效果', element: 'ice', pools: ['element'], tags: ['ice'], weight: 1.0, decay: 1.0, exhaust: true },
    poison_attach: { id: 'poison_attach', name: '毒附魔', desc: '每次命中附加毒效果', element: 'poison', pools: ['element'], tags: ['poison'], weight: 1.0, decay: 1.0, exhaust: true },
    shock_attach: { id: 'shock_attach', name: '感电附魔', desc: '每次命中附加感电效果', element: 'shock', pools: ['element'], tags: ['shock'], weight: 0.8, decay: 1.0, exhaust: true },
    bleed_attach: { id: 'bleed_attach', name: '流血附魔', desc: '每次命中附加流血效果', element: 'bleed', pools: ['element'], tags: ['bleed'], weight: 0.7, decay: 1.0, exhaust: true },
    armor_break_attach: { id: 'armor_break_attach', name: '破甲附魔', desc: '每次命中附加破甲效果', element: 'armor_break', pools: ['element'], tags: ['armor_break'], weight: 0.8, decay: 1.0, exhaust: true },
    weak_attach: { id: 'weak_attach', name: '虚弱附魔', desc: '每次命中附加虚弱效果', element: 'weak', pools: ['element'], tags: ['weak'], weight: 0.7, decay: 1.0, exhaust: true },
    mark_attach: { id: 'mark_attach', name: '标记附魔', desc: '每次命中附加标记效果', element: 'mark', pools: ['element'], tags: ['mark'], weight: 0.6, decay: 1.0, exhaust: true },

    // 11 套装
    set_fire: { id: 'set_fire', name: '火焰套装', desc: '火效果伤害 +30%，火效果持续时间 +3 秒', req: { fire: 2 }, pools: ['set'], tags: [], weight: 0.5, decay: 1.0, exhaust: true },
    set_ice: { id: 'set_ice', name: '冰霜套装', desc: '冻结/减速持续时间 +50%，对冻结目标伤害 +50%', req: { ice: 2 }, pools: ['set'], tags: [], weight: 0.5, decay: 1.0, exhaust: true },
    set_poison: { id: 'set_poison', name: '剧毒套装', desc: '毒效果不衰减，毒爆范围 +50%', req: { poison: 2 }, pools: ['set'], tags: [], weight: 0.5, decay: 1.0, exhaust: true },
    set_shock: { id: 'set_shock', name: '感电套装', desc: '感电连锁目标 +2，导电范围 +50%', req: { shock: 2 }, pools: ['set'], tags: [], weight: 0.5, decay: 1.0, exhaust: true },
    set_projectile: { id: 'set_projectile', name: '弹幕套装', desc: '投射物数量 +1，弹速 +30%', req: { projectile: 3 }, pools: ['set'], tags: [], weight: 0.4, decay: 1.0, exhaust: true },
    set_familiar: { id: 'set_familiar', name: '跟班套装', desc: '主跟班数量 +1，召唤物属性继承系数 +25%（上限 100%）', req: { familiar: 5 }, pools: ['set'], tags: [], weight: 0.4, decay: 1.0, exhaust: true },
    set_familiar_swarm: { id: 'set_familiar_swarm', name: '蜂群套装', desc: '主跟班生成时额外生成 1 个微型体，触发类生成间隔 -30%', req: { familiar: 4, spawn: 4 }, pools: ['set'], tags: [], weight: 0.4, decay: 1.0, exhaust: true },
    set_trigger: { id: 'set_trigger', name: '触发套装', desc: '所有组合额外结算概率 +20 个百分点，效果数值 +25%', req: { onHit: 3 }, pools: ['set'], tags: [], weight: 0.4, decay: 1.0, exhaust: true },
    set_element: { id: 'set_element', name: '元素套装', desc: '元素链上限 +2（到 7），元素伤害 +25%', req: { element: 3 }, pools: ['set'], tags: [], weight: 0.3, decay: 1.0, exhaust: true },
    set_defense: { id: 'set_defense', name: '防御套装', desc: '减伤 +15%，护盾上限 +30', req: { defense: 2 }, pools: ['set'], tags: [], weight: 0.4, decay: 1.0, exhaust: true },
    set_active: { id: 'set_active', name: '主动套装', desc: '主动道具充能 -1 房间（最少 1）', req: { active: 3 }, pools: ['set'], tags: [], weight: 0.4, decay: 1.0, exhaust: true },

    // 23 属性件
    damage_up: { id: 'damage_up', name: '伤害', desc: '所有伤害 +15%', stat: 'damage', mode: 'mul', value: 0.15, pools: ['stat'], tags: [], weight: 1.0, decay: 0.4, exhaust: false },
    fire_rate_up: { id: 'fire_rate_up', name: '射速', desc: '攻速/射速 +15%', stat: 'fireRate', mode: 'mul', value: 0.15, pools: ['stat'], tags: [], weight: 1.0, decay: 0.4, exhaust: false },
    range_up: { id: 'range_up', name: '射程', desc: '攻击距离 +20%', stat: 'range', mode: 'mul', value: 0.20, pools: ['stat'], tags: [], weight: 0.9, decay: 0.4, exhaust: false },
    projectile_speed_up: { id: 'projectile_speed_up', name: '弹速', desc: '投射物速度 +20%', stat: 'projectileSpeed', mode: 'mul', value: 0.20, pools: ['stat'], tags: [], weight: 0.9, decay: 0.4, exhaust: false },
    move_speed_up: { id: 'move_speed_up', name: '移速', desc: '移动速度 +10%', stat: 'moveSpeed', mode: 'mul', value: 0.10, pools: ['stat'], tags: [], weight: 0.8, decay: 0.4, exhaust: false },
    luck_up: { id: 'luck_up', name: '幸运', desc: '幸运 +1', stat: 'luck', mode: 'add', value: 1, pools: ['stat'], tags: [], weight: 0.8, decay: 0.4, exhaust: false },
    crit_chance_up: { id: 'crit_chance_up', name: '暴击率', desc: '暴击率 +8%', stat: 'critChance', mode: 'add', value: 0.08, pools: ['stat'], tags: [], weight: 0.9, decay: 0.4, exhaust: false },
    crit_damage_up: { id: 'crit_damage_up', name: '暴击伤害', desc: '暴击伤害 +25%', stat: 'critDamage', mode: 'add', value: 0.25, pools: ['stat'], tags: [], weight: 0.8, decay: 0.4, exhaust: false },
    aoe_radius_up: { id: 'aoe_radius_up', name: '范围', desc: '范围效果 +20%', stat: 'aoeRadius', mode: 'mul', value: 0.20, pools: ['stat'], tags: [], weight: 0.8, decay: 0.4, exhaust: false },
    projectile_count_up: { id: 'projectile_count_up', name: '投射物数量', desc: '投射物 +1', stat: 'projectileCount', mode: 'add', value: 1, pools: ['stat'], tags: [], weight: 0.8, decay: 1.0, exhaust: true },
    element_damage_up: { id: 'element_damage_up', name: '元素伤害', desc: '元素链复合效果伤害 +20%', stat: 'elementDamage', mode: 'mul', value: 0.20, pools: ['stat'], tags: [], weight: 0.8, decay: 0.4, exhaust: false },
    dot_damage_up: { id: 'dot_damage_up', name: '持续伤害', desc: '持续伤害 +25%', stat: 'dotDamage', mode: 'mul', value: 0.25, pools: ['stat'], tags: [], weight: 0.8, decay: 0.4, exhaust: false },
    tick_rate_up: { id: 'tick_rate_up', name: '跳速', desc: '持续伤害跳速 +20%', stat: 'tickRate', mode: 'mul', value: 0.20, pools: ['stat'], tags: [], weight: 0.8, decay: 0.4, exhaust: false },
    cooldown_down: { id: 'cooldown_down', name: '冷却缩减', desc: '冷却 -10%', stat: 'cooldown', mode: 'mul', value: 0.10, pools: ['stat'], tags: [], weight: 0.9, decay: 0.4, exhaust: false },
    max_health_up: { id: 'max_health_up', name: '最大生命', desc: '最大生命 +20', stat: 'maxHp', mode: 'add', value: 20, pools: ['stat'], tags: [], weight: 0.9, decay: 0.4, exhaust: false },
    shield_up: { id: 'shield_up', name: '护盾', desc: '护盾上限 +15', stat: 'shield', mode: 'add', value: 15, pools: ['stat'], tags: [], weight: 0.8, decay: 0.4, exhaust: false },
    damage_reduction_up: { id: 'damage_reduction_up', name: '减伤', desc: '减伤 +5%', stat: 'damageReduction', mode: 'add', value: 0.05, pools: ['stat'], tags: [], weight: 0.7, decay: 0.4, exhaust: false },
    life_steal_up: { id: 'life_steal_up', name: '吸血', desc: '吸血 +3%', stat: 'lifeSteal', mode: 'add', value: 0.03, pools: ['stat'], tags: [], weight: 0.7, decay: 0.4, exhaust: false },
    dodge_up: { id: 'dodge_up', name: '闪避', desc: '闪避 +5%', stat: 'dodge', mode: 'add', value: 0.05, pools: ['stat'], tags: [], weight: 0.6, decay: 0.4, exhaust: false },
    regen_up: { id: 'regen_up', name: '回复', desc: '每秒回血 +0.5', stat: 'regen', mode: 'add', value: 0.5, pools: ['stat'], tags: [], weight: 0.7, decay: 0.4, exhaust: false },
    armor_pen_up: { id: 'armor_pen_up', name: '破甲穿透', desc: '破甲穿透 +10%', stat: 'armorPen', mode: 'add', value: 0.10, pools: ['stat'], tags: [], weight: 0.7, decay: 0.4, exhaust: false },
    execute_up: { id: 'execute_up', name: '处决阈值', desc: '处决阈值 +5%', stat: 'execute', mode: 'add', value: 0.05, pools: ['stat'], tags: [], weight: 0.7, decay: 0.4, exhaust: false },
    thorns_damage_up: { id: 'thorns_damage_up', name: '反伤伤害', desc: '反伤 +15%', stat: 'thornsDamage', mode: 'mul', value: 0.15, pools: ['stat'], tags: [], weight: 0.8, decay: 0.4, exhaust: false },

    // 15 跟班件
    familiar_damage_up: { id: 'familiar_damage_up', name: '跟班伤害', desc: '召唤物伤害 +20%', stat: 'familiarDamage', mode: 'mul', value: 0.20, pools: ['familiar'], tags: ['familiar'], weight: 1.0, decay: 0.4, exhaust: false },
    familiar_speed_up: { id: 'familiar_speed_up', name: '跟班攻速', desc: '召唤物攻速 +15%', stat: 'familiarFireRate', mode: 'mul', value: 0.15, pools: ['familiar'], tags: ['familiar'], weight: 0.9, decay: 0.4, exhaust: false },
    familiar_move_speed_up: { id: 'familiar_move_speed_up', name: '跟班移速', desc: '召唤物移速 +15%', stat: 'familiarMoveSpeed', mode: 'mul', value: 0.15, pools: ['familiar'], tags: ['familiar'], weight: 0.8, decay: 0.4, exhaust: false },
    familiar_range_up: { id: 'familiar_range_up', name: '跟班射程', desc: '召唤物攻击范围 +25%', stat: 'familiarRange', mode: 'mul', value: 0.25, pools: ['familiar'], tags: ['familiar'], weight: 0.8, decay: 0.4, exhaust: false },
    familiar_health_up: { id: 'familiar_health_up', name: '跟班生命', desc: '召唤物生命 +30%', stat: 'familiarHealth', mode: 'mul', value: 0.30, pools: ['familiar'], tags: ['familiar'], weight: 0.7, decay: 0.4, exhaust: false },
    familiar_size_up: { id: 'familiar_size_up', name: '跟班体型', desc: '召唤物体型 +20%', stat: 'familiarSize', mode: 'mul', value: 0.20, pools: ['familiar'], tags: ['familiar'], weight: 0.5, decay: 0.4, exhaust: false },
    familiar_crit_up: { id: 'familiar_crit_up', name: '跟班暴击', desc: '召唤物暴击率 +10%', stat: 'familiarCrit', mode: 'add', value: 0.10, pools: ['familiar'], tags: ['familiar'], weight: 0.7, decay: 0.4, exhaust: false },
    familiar_duration_up: { id: 'familiar_duration_up', name: '临时跟班时长', desc: '临时召唤物持续时间 +30%', stat: 'familiarDuration', mode: 'mul', value: 0.30, pools: ['familiar'], tags: ['familiar'], weight: 0.7, decay: 0.4, exhaust: false },
    familiar_count_up: { id: 'familiar_count_up', name: '跟班数量', desc: '主跟班数量 +1', stat: 'familiarCount', mode: 'add', value: 1, pools: ['familiar'], tags: ['familiar'], weight: 0.6, decay: 1.0, exhaust: true },
    familiar_spawn_rate_up: { id: 'familiar_spawn_rate_up', name: '生成频率', desc: '触发类召唤物生成间隔 -20%', stat: 'familiarSpawnRate', mode: 'mul', value: 0.20, pools: ['familiar'], tags: ['familiar'], weight: 0.6, decay: 0.4, exhaust: false },
    familiar_inherit_up: { id: 'familiar_inherit_up', name: '元素强度继承', desc: '召唤物元素效果强度继承比例 +15%（默认 50%，上限 100%）', stat: 'elemInherit', mode: 'add', value: 0.15, pools: ['familiar'], tags: ['familiar'], weight: 0.8, decay: 1.0, exhaust: true },
    familiar_stat_inherit: { id: 'familiar_stat_inherit', name: '属性继承', desc: '召唤物继承角色战斗属性系数 +30%（默认 50%，上限 100%）', stat: 'inherit', mode: 'add', value: 0.30, pools: ['familiar'], tags: ['familiar'], weight: 0.6, decay: 1.0, exhaust: true },
    familiar_element_copy: { id: 'familiar_element_copy', name: '元素复制', desc: '召唤物生成时复制元素链最后一个元素', special: 'elementCopy', pools: ['familiar'], tags: ['familiar', 'element'], weight: 0.5, decay: 1.0, exhaust: true },
    familiar_element_echo: { id: 'familiar_element_echo', name: '元素回响', desc: '召唤物命中 20% 概率触发当前元素链结算（对命中目标）', special: 'elementEcho', chance: 0.20, pools: ['familiar'], tags: ['familiar', 'element'], weight: 0.4, decay: 1.0, exhaust: true },
    familiar_trigger_copy: { id: 'familiar_trigger_copy', name: '触发复制', desc: '召唤物命中事件也触发角色监听 on_hit 的组合（共享组合 ICD）', special: 'triggerCopy', pools: ['familiar'], tags: ['familiar', 'onHit'], weight: 0.4, decay: 1.0, exhaust: true },

    // 8 形态件
    form_shotgun: { id: 'form_shotgun', name: '霰弹', desc: '主攻击变为扇形霰弹', group: '弹幕组', formTags: ['projectile', 'aoe'], pools: ['form'], tags: ['projectile', 'aoe'], weight: 0.5, decay: 1.0, exhaust: true },
    form_boomerang: { id: 'form_boomerang', name: '回旋', desc: '主攻击变为回旋标', group: '回旋组', formTags: ['melee', 'projectile', 'return'], pools: ['form'], tags: ['melee', 'projectile', 'return'], weight: 0.5, decay: 1.0, exhaust: true },
    form_beam: { id: 'form_beam', name: '光束', desc: '主攻击变为持续光束', group: '光束组', formTags: ['beam', 'aoe'], pools: ['form'], tags: ['beam', 'aoe'], weight: 0.4, decay: 1.0, exhaust: true },
    form_laser: { id: 'form_laser', name: '激光', desc: '主攻击变为瞬发激光', group: '光束组', formTags: ['beam', 'pierce'], pools: ['form'], tags: ['beam', 'pierce'], weight: 0.4, decay: 1.0, exhaust: true },
    form_missile: { id: 'form_missile', name: '导弹', desc: '主攻击变为追踪导弹', group: '弹幕组', formTags: ['projectile', 'homing', 'aoe'], pools: ['form'], tags: ['projectile', 'homing', 'aoe'], weight: 0.4, decay: 1.0, exhaust: true },
    form_chain_lightning: { id: 'form_chain_lightning', name: '连锁闪电', desc: '主攻击变为连锁闪电', group: null, formTags: ['chain', 'element'], pools: ['form'], tags: ['chain', 'element'], weight: 0.4, decay: 1.0, exhaust: true },
    form_orbital: { id: 'form_orbital', name: '环绕攻击', desc: '主攻击变为环绕物', group: '召唤组', formTags: ['orbit', 'aoe'], pools: ['form'], tags: ['orbit', 'aoe'], weight: 0.4, decay: 1.0, exhaust: true },
    form_summon_attack: { id: 'form_summon_attack', name: '召唤攻击', desc: '主攻击变为召唤物攻击', group: '召唤组', formTags: ['familiar', 'spawn'], pools: ['form'], tags: ['familiar', 'spawn'], weight: 0.4, decay: 1.0, exhaust: true },

    // 7 主动件
    active_nuke: { id: 'active_nuke', name: '核弹', desc: '对全屏敌人造成一次等值于当前链强度 × 2 的伤害，并结算当前元素链', chargeRooms: 6, pools: ['active'], tags: ['active'], weight: 0.5, decay: 1.0, exhaust: true },
    active_heal: { id: 'active_heal', name: '治疗', desc: '回复 50% 最大生命', chargeRooms: 4, pools: ['active'], tags: ['active'], weight: 0.6, decay: 1.0, exhaust: true },
    active_shield: { id: 'active_shield', name: '护盾', desc: '获得 10 秒无敌护盾', chargeRooms: 3, pools: ['active'], tags: ['active'], weight: 0.5, decay: 1.0, exhaust: true },
    active_summon_swarm: { id: 'active_summon_swarm', name: '召唤蜂群', desc: '召唤 5 个临时主跟班，持续 10 秒', chargeRooms: 5, pools: ['active', 'familiar'], tags: ['active'], weight: 0.5, decay: 1.0, exhaust: true },
    active_element_burst: { id: 'active_element_burst', name: '元素爆发', desc: '对全屏敌人结算一次当前元素链（全部相邻对 + 终态，不含附加元素）', chargeRooms: 4, pools: ['active'], tags: ['active'], weight: 0.4, decay: 1.0, exhaust: true },
    active_time_stop: { id: 'active_time_stop', name: '时间停止', desc: '敌人静止 3 秒', chargeRooms: 6, pools: ['active'], tags: ['active'], weight: 0.4, decay: 1.0, exhaust: true },
    active_reroll: { id: 'active_reroll', name: '重抽', desc: '重新生成当前三选一选项（不消耗抽取次数）', chargeRooms: 3, pools: ['active'], tags: ['active'], weight: 0.4, decay: 1.0, exhaust: true },

    // 4 配对修饰器
    explosive_mod: { id: 'explosive_mod', name: '爆燃增强', cond: '含 (火,毒) 相邻对', desc: '爆燃反应范围 +50%', pools: ['element', 'meta'], tags: ['element'], weight: 0.4, decay: 1.0, exhaust: true },
    chain_mod: { id: 'chain_mod', name: '连锁增强', cond: '含 [shock]（感电）', desc: '感电连锁 +2 个目标', pools: ['element', 'meta'], tags: ['element'], weight: 0.4, decay: 1.0, exhaust: true },
    melt_mod: { id: 'melt_mod', name: '融化增强', cond: '含 (火,冰) 相邻对', desc: '融化反应伤害 ×2', pools: ['element', 'meta'], tags: ['element'], weight: 0.4, decay: 1.0, exhaust: true },
    conduct_mod: { id: 'conduct_mod', name: '导电增强', cond: '含 (冰,电) 相邻对', desc: '导电反应范围 +50%', pools: ['element', 'meta'], tags: ['element'], weight: 0.4, decay: 1.0, exhaust: true },

    // 元效果与代价
    chain_extend: { id: 'chain_extend', name: '链扩展', desc: '元素链上限 5→7；链长强度衰减系数由 0.15 降为 0.09', pools: ['meta'], tags: ['element'], weight: 0.20, decay: 1.0, exhaust: true },
    chain_reverse: { id: 'chain_reverse', name: '链反转', desc: '元素链从右到左结算；顺序终态按反转后的顺序匹配', pools: ['meta'], tags: ['element'], weight: 0.10, decay: 1.0, exhaust: true },
    chain_lock: { id: 'chain_lock', name: '链锁定', desc: '元素链不再接受新元素追加（active_duplicate 等无效）', pools: ['meta'], tags: ['element'], weight: 0.08, decay: 1.0, exhaust: true },
    stack_share: { id: 'stack_share', name: '效果共享', desc: '元素链中同一元素去重（只保留最后一次加入的位置）', pools: ['meta'], tags: ['element'], weight: 0.10, decay: 1.0, exhaust: true },
    recursion_deep: { id: 'recursion_deep', name: '递归加深', desc: '链深上限 +2（硬上限 7）', pools: ['meta'], tags: [], weight: 0.12, decay: 1.0, exhaust: true },
    time_dilation: { id: 'time_dilation', name: '时间膨胀', desc: '元素/状态持续时间 +50%，所有组合 ICD +50%', pools: ['meta'], tags: [], weight: 0.10, decay: 1.0, exhaust: true },
    instant_resolve: { id: 'instant_resolve', name: '瞬间结算', desc: '所有持续伤害在施加时一次性结算，总伤害 ×0.6，不再跳伤', pools: ['meta'], tags: ['dot'], weight: 0.15, decay: 1.0, exhaust: true },
    rule_reverse: { id: 'rule_reverse', name: '规则反转', desc: '所有监听 on_hit 的组合改为监听 on_hurt', pools: ['meta'], tags: [], weight: 0.08, decay: 1.0, exhaust: true },
    active_slot_up: { id: 'active_slot_up', name: '主动槽扩展', desc: '主动道具槽位 2→3', pools: ['meta'], tags: ['active'], weight: 0.08, decay: 1.0, exhaust: true },
    cost_exempt: { id: 'cost_exempt', name: '代价豁免', desc: '所有代价的不利数值 ×0.5，代价类 buff 的收益不变', pools: ['meta'], tags: [], weight: 0.08, decay: 1.0, exhaust: true },
    cost_damage_up: { id: 'cost_damage_up', name: '狂暴', desc: '伤害加区 +40%；移速 -15%', benefit: { stat: 'damage', mode: 'add', value: 0.40 }, cost: { stat: 'moveSpeed', mode: 'mul', value: -0.15 }, pools: ['meta'], tags: [], weight: 0.8, decay: 0.4, exhaust: false },
    cost_speed_up: { id: 'cost_speed_up', name: '疾速', desc: '攻速加区 +30%；冷却时间 +10%', benefit: { stat: 'fireRate', mode: 'add', value: 0.30 }, cost: { stat: 'cooldown', mode: 'mul', value: -0.10 }, pools: ['meta'], tags: [], weight: 0.8, decay: 0.4, exhaust: false },
    cost_health_down: { id: 'cost_health_down', name: '舍身', desc: '伤害加区 +25%；最大生命 -20%', benefit: { stat: 'damage', mode: 'add', value: 0.25 }, cost: { stat: 'maxHp', mode: 'mul', value: -0.20 }, pools: ['meta'], tags: [], weight: 0.8, decay: 0.4, exhaust: false },
    cost_enemy_speed: { id: 'cost_enemy_speed', name: '挑衅', desc: '伤害加区 +35%；本场敌人移速 +30%', benefit: { stat: 'damage', mode: 'add', value: 0.35 }, cost: { stat: 'enemyMoveSpeed', mode: 'mul', value: 0.30 }, pools: ['meta'], tags: [], weight: 0.6, decay: 0.4, exhaust: false }
  };

  // 9 池及权重
  const POOLS = ['part', 'modifier', 'element', 'stat', 'familiar', 'form', 'active', 'meta', 'set'];
  const POOL_NAMES = {
    part: '部件池', modifier: '修饰器池', element: '元素池', stat: '数值池',
    familiar: '跟班池', form: '形态池', active: '主动池', meta: '元效果池', set: '套装池'
  };
  const POOL_WEIGHTS = {
    part: 0.30, modifier: 0.09, element: 0.13, stat: 0.10,
    familiar: 0.10, form: 0.10, active: 0.06, meta: 0.07, set: 0.05
  };

  // 10 条双生共鸣
  const RESONANCES = [
    { id: 'res_melt', name: '冰火共鸣', desc: '融化反应伤害 +30%', cond: { chain_has: ['fire', 'ice'], chain_len_min: 3 }, effect: { tag: 'melt', dmgPct: 0.30 } },
    { id: 'res_burn', name: '爆燃共鸣', desc: '爆燃反应伤害 +30%', cond: { chain_has: ['fire', 'poison'], chain_len_min: 3 }, effect: { tag: 'explosive', dmgPct: 0.30 } },
    { id: 'res_shock', name: '导电共鸣', desc: '导电反应伤害 +40%', cond: { chain_has: ['ice', 'shock'], chain_len_min: 3 }, effect: { tag: 'conduct', dmgPct: 0.40 } },
    { id: 'res_crit', name: '暴击弹幕', desc: '暴击伤害 +15%；暴击时额外发射 2 发追踪子弹（60% 伤害）', cond: { attack_projectile: true, on_crit_combo: true }, effect: { critDmgAdd: 0.15, extraShots: 2, extraShotPct: 0.60 } },
    { id: 'res_crit_element', name: '元素暴击', desc: '暴击时对目标追加一次元素链结算（70% 强度）', cond: { chain_len_min: 3, on_crit_combo: true }, effect: { chainPct: 0.70 } },
    { id: 'res_thorns', name: '荆棘壁垒', desc: '受击时对 120px 内敌人造成 1.5×攻击力伤害', cond: { tags: { defense: 2 }, has_trigger: ['T_hurt'] }, effect: { radius: 120, dmgMult: 1.5 } },
    { id: 'res_barrage', name: '弹幕炼金', desc: '玩家投射物命中时附加链末端元素（80% 强度）', cond: { passives_min: 2, chain_len_min: 1 }, effect: { elemPct: 0.80 } },
    { id: 'res_familiar', name: '跟班齐射', desc: '跟班每次攻击发射 2 发，命中附加链末端元素（80% 强度）', cond: { tags: { familiar: 6 }, chain_len_min: 1 }, effect: { shots: 2, elemPct: 0.80 } },
    { id: 'res_overcharge', name: '超频', desc: '所有组合 ICD -20%', cond: { combos_min: 8 }, effect: { icdMult: 0.80 } },
    { id: 'res_guardian', name: '元素护壁', desc: '使用主动时对所有敌人结算一次元素链（70% 强度）', cond: { active_min: 2, chain_len_min: 3 }, effect: { chainPct: 0.70 } }
  ];

  // 10 条以撒式两两协同
  const SYNERGIES = [
    { id: 'syn_split_pierce', name: '裂片风暴', req: ['E_pierce', 'E_split'], desc: '分裂弹伤害不再衰减，所有投射物额外 +1 穿透', color: '#ff6b6b' },
    { id: 'syn_cluster', name: '集束炸弹', req: ['E_explode', 'E_split'], desc: '投射物命中时额外爆炸（55px，35% 伤害）', color: '#ff9f43' },
    { id: 'syn_boomerang', name: '回旋飞盘', req: ['E_return', 'E_bounce'], desc: '回旋弹 +1 弹跳，伤害 +15%', color: '#48dbfb' },
    { id: 'syn_bomb_familiar', name: '自爆跟班', req: ['E_spawn', 'E_explode'], desc: '跟班/微型体的子弹命中时爆炸（55px，50% 伤害）', color: '#ee5253' },
    { id: 'syn_taunt_bomb', name: '嘲讽炸弹', req: ['E_taunt', 'E_explode'], desc: '嘲讽触发时在中心炸一次（110px，80% 攻击力）', color: '#feca57' },
    { id: 'syn_holy_bulwark', name: '神圣壁垒', req: ['E_shield', 'E_heal'], desc: '获得护盾时回复 1.5% 生命；获得治疗时额外获得 2 护盾', color: '#f6e58d' },
    { id: 'syn_ironwall', name: '铁壁', req: ['E_block', 'E_shield'], desc: '格挡成功后获得 10 点护盾', color: '#576574' },
    { id: 'syn_elemental_burst', name: '元素爆裂', req: ['E_apply_state', 'E_explode'], desc: '爆炸命中时对存活敌人附加元素链末端元素（60% 强度）', color: '#a29bfe' },
    { id: 'syn_pierce_return', name: '穿心回旋', req: ['E_pierce', 'E_return'], desc: '投射物额外 +2 穿透，伤害 +20%', color: '#00d2d3' },
    { id: 'syn_bounce_bomb', name: '弹跳炸弹', req: ['E_bounce', 'E_explode'], desc: '投射物每次弹跳时爆炸（50px，40% 伤害）', color: '#ff9ff3' }
  ];

  // 部件池归属
  for (const id in TRIGGERS) {
    TRIGGERS[id].kind = 'part'; TRIGGERS[id].subtype = 'trigger'; TRIGGERS[id].pools = ['part'];
  }
  for (const id in EFFECTS) {
    const pools = id === 'E_spawn' ? ['part', 'familiar'] : (id === 'E_apply_state' ? ['part', 'element'] : ['part']);
    EFFECTS[id].kind = 'part'; EFFECTS[id].subtype = 'effect'; EFFECTS[id].pools = pools;
  }
  for (const id in MODIFIERS) {
    MODIFIERS[id].kind = 'part'; MODIFIERS[id].subtype = 'modifier'; MODIFIERS[id].pools = ['modifier'];
  }
  for (const id in OVERALL_ITEMS) {
    OVERALL_ITEMS[id].kind = 'overall';
  }

  // 自动构建索引
  const ALL_ITEMS = [];
  for (const id in TRIGGERS) ALL_ITEMS.push(TRIGGERS[id]);
  for (const id in EFFECTS) ALL_ITEMS.push(EFFECTS[id]);
  for (const id in MODIFIERS) ALL_ITEMS.push(MODIFIERS[id]);
  for (const id in OVERALL_ITEMS) ALL_ITEMS.push(OVERALL_ITEMS[id]);

  const ITEMS_BY_ID = {};
  for (const item of ALL_ITEMS) ITEMS_BY_ID[item.id] = item;

  const POOL_ITEMS = {};
  for (const pool of POOLS) POOL_ITEMS[pool] = [];
  for (const item of ALL_ITEMS) {
    for (const pool of item.pools) {
      if (POOL_ITEMS[pool]) POOL_ITEMS[pool].push(item.id);
    }
  }

  const DATA = {
    CONSTANTS,
    ELEMENTS,
    ELEMENT_ORDER,
    REACTIONS,
    COLLECTION_FINALS,
    SEQ_FINALS,
    TRIGGERS,
    PITY_TRIGGERS,
    SPARSE_TRIGGERS,
    SELECTORS,
    EFFECTS,
    MODIFIERS,
    OVERALL_ITEMS,
    POOLS,
    POOL_NAMES,
    POOL_WEIGHTS,
    RESONANCES,
    SYNERGIES,
    ALL_ITEMS,
    ITEMS_BY_ID,
    POOL_ITEMS,
    lookupReaction
  };

  RG.DATA = DATA;
  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
})(typeof window !== 'undefined' ? window : globalThis);
