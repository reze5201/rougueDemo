/**
 * 部件化 Buff 系统 v3.0 · 纯逻辑引擎
 * 不依赖 DOM / Canvas，可在浏览器经典 script 或 Node.js 中直接运行。
 */
(function (root) {
  const RG = (root.RG = root.RG || {});
  const DATA = RG.DATA || (typeof require === 'function' ? require('./data.js') : null);
  const C = DATA.CONSTANTS;

  // ==================== 工具函数 ====================
  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function intersect(a, b) {
    if (!a || !b || !a.length || !b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (b.indexOf(a[i]) !== -1) return true;
    }
    return false;
  }

  function uniq(arr) {
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      if (out.indexOf(arr[i]) === -1) out.push(arr[i]);
    }
    return out;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function addTags(session, tags, delta) {
    if (!tags) return;
    for (let i = 0; i < tags.length; i++) {
      const t = tags[i];
      session.tagCounts[t] = Math.max(0, (session.tagCounts[t] || 0) + delta);
    }
  }

  function hasOverall(session, id) {
    return session.overallList.indexOf(id) !== -1;
  }

  function countOverall(session, id) {
    let n = 0;
    for (let i = 0; i < session.overallList.length; i++) {
      if (session.overallList[i] === id) n++;
    }
    return n;
  }

  function hasEffectId(session, effectId) {
    for (let i = 0; i < session.effectInstances.length; i++) {
      if (session.effectInstances[i].effectId === effectId) return true;
    }
    return false;
  }

  function countEffectId(session, effectId) {
    let n = 0;
    for (let i = 0; i < session.effectInstances.length; i++) {
      if (session.effectInstances[i].effectId === effectId) n++;
    }
    return n;
  }

  function hasTriggerId(session, triggerId) {
    for (let i = 0; i < session.triggerInstances.length; i++) {
      const t = session.triggerInstances[i];
      if (!t.implicit && t.triggerId === triggerId) return true;
    }
    return false;
  }

  function findTriggerInst(session, instanceId) {
    for (let i = 0; i < session.triggerInstances.length; i++) {
      if (session.triggerInstances[i].instanceId === instanceId) return session.triggerInstances[i];
    }
    return null;
  }

  function findEffectInst(session, instanceId) {
    for (let i = 0; i < session.effectInstances.length; i++) {
      if (session.effectInstances[i].instanceId === instanceId) return session.effectInstances[i];
    }
    return null;
  }

  function findModifierInst(session, instanceId) {
    for (let i = 0; i < session.modifierInstances.length; i++) {
      if (session.modifierInstances[i].instanceId === instanceId) return session.modifierInstances[i];
    }
    return null;
  }

  function findCombo(session, comboId) {
    for (let i = 0; i < session.combos.length; i++) {
      if (session.combos[i].id === comboId) return session.combos[i];
    }
    return null;
  }

  // ==================== 创建会话 ====================
  function createSession(seed, opts) {
    const s = seed == null ? Math.floor(Math.random() * 1e9) : seed;
    const options = opts || {};
    const maxRooms = options.maxRooms || 12;
    return {
      seed: s,
      rng: mulberry32(s),
      drawIndex: 0,
      formPoolPicks: 0,
      maxRooms: maxRooms,
      room: 1,
      baseStats: {
        hp: 100,
        dmg: 14,
        fireRate: 3.4,
        speed: 235,
        projSpeed: 540,
        range: 440,
        critChance: 0.12,
        critDmg: 1.5,
        aoeRadius: 68,
        projCount: 1,
        shieldMax: 0,
        dodge: 0.05,
        dr: 0,
        lifeSteal: 0,
        regen: 0,
        luck: 0,
        armorPen: 0,
        execute: 0,
        familiarInherit: 0.5,
        elemInherit: 0.5,
        activeSlots: 2
      },
      hp: 100,
      shield: 0,
      baseAttackTags: ['projectile'],
      currentForm: null,
      activeSlots: [], // { id, charge, maxCharge }
      triggerInstances: [
        { instanceId: 'T_hit_0', triggerId: 'T_hit', order: 0, implicit: true }
      ],
      effectInstances: [],
      modifierInstances: [],
      combos: [],
      pendingEffects: [],
      pendingModifiers: [],
      itemsDrawn: {},
      exhausted: {},
      elementChain: [],
      tagCounts: {},
      sets: {},
      resonances: [],
      synergies: [],
      overallList: [],
      echoQueue: [],
      consecutiveHits: 0,
      lastHitTime: -99,
      nextSeq: 1,
      lastLog: []
    };
  }

  // ==================== 标签与匹配 ====================
  function getCurrentAttackTags(session) {
    if (session.currentForm && DATA.OVERALL_ITEMS[session.currentForm]) {
      return DATA.OVERALL_ITEMS[session.currentForm].formTags || session.baseAttackTags;
    }
    return session.baseAttackTags;
  }

  function getTriggerEvent(session, trigInst) {
    const def = DATA.TRIGGERS[trigInst.triggerId];
    if (!def) return 'on_hit';
    if (hasOverall(session, 'rule_reverse') && trigInst.triggerId === 'T_hit') {
      return 'on_hurt';
    }
    return def.event;
  }

  function getTriggerEffectiveTags(session, trigInst) {
    const def = DATA.TRIGGERS[trigInst.triggerId];
    if (!def) return [];
    const ev = getTriggerEvent(session, trigInst);
    const hitEvents = ['on_hit', 'on_crit', 'on_kill', 'on_hurt', 'on_dodge'];
    if (hitEvents.indexOf(ev) !== -1) {
      return uniq((def.tags || []).concat(getCurrentAttackTags(session)));
    }
    return (def.tags || []).slice();
  }

  function selectorLegal(selectorId, eventKind) {
    const sel = DATA.SELECTORS[selectorId];
    if (!sel) return false;
    if (sel.legalEvents === null || sel.legalEvents === undefined) return true;
    if (eventKind === '*') return true;
    return sel.legalEvents.indexOf(eventKind) !== -1;
  }

  function matchEffect(session, effDef, trigInst) {
    if (!effDef) return false;
    if (!effDef.appTags || effDef.appTags.length === 0) return true;
    const effTags = getTriggerEffectiveTags(session, trigInst);
    if (effTags.length === 0) return true;
    return intersect(effDef.appTags, effTags);
  }

  function matchModifier(session, modDef, combo) {
    if (!modDef) return false;
    if (!modDef.appTags || modDef.appTags.length === 0) return true;
    const trig = findTriggerInst(session, combo.triggerInstanceId);
    const eff = findEffectInst(session, combo.effectInstanceId);
    if (!trig || !eff) return false;
    const effDef = DATA.EFFECTS[eff.effectId];
    const sel = effDef ? DATA.SELECTORS[effDef.selector] : null;
    const targetTags = uniq(
      getTriggerEffectiveTags(session, trig)
        .concat(effDef ? effDef.tags || [] : [])
        .concat(eff && eff.elementChoice ? [eff.elementChoice] : [])
        .concat(sel ? sel.tags || [] : [])
    );
    return intersect(modDef.appTags, targetTags);
  }

  function hasFamiliarSource(session) {
    if (hasEffectId(session, 'E_spawn')) return true;
    if (hasOverall(session, 'familiar_count_up')) return true;
    if (session.currentForm === 'form_summon_attack') return true;
    for (let i = 0; i < session.activeSlots.length; i++) {
      if (session.activeSlots[i].id === 'active_summon_swarm') return true;
    }
    return false;
  }

  function getChainLimit(session) {
    if (hasOverall(session, 'chain_lock')) return C.CHAIN_LIMIT_DEFAULT;
    if (hasOverall(session, 'chain_extend') || session.sets.set_element === 'active') {
      return C.CHAIN_LIMIT_EXTENDED;
    }
    return C.CHAIN_LIMIT_DEFAULT;
  }

  function getFullElementChain(session) {
    const chain = session.elementChain.slice();
    for (let i = 0; i < session.effectInstances.length; i++) {
      const e = session.effectInstances[i];
      if (e.effectId === 'E_apply_state' && e.elementChoice) {
        chain.push(e.elementChoice);
      }
    }
    let out = chain;
    if (hasOverall(session, 'stack_share')) {
      const seen = {};
      const dedup = [];
      for (let i = out.length - 1; i >= 0; i--) {
        if (!seen[out[i]]) {
          seen[out[i]] = true;
          dedup.unshift(out[i]);
        }
      }
      out = dedup;
    }
    const limit = getChainLimit(session);
    if (out.length > limit) out = out.slice(out.length - limit);
    return out;
  }

  function hasTag(session, tag, min) {
    return (session.tagCounts[tag] || 0) >= min;
  }

  function countProjPassives(session) {
    let n = 0;
    const ids = ['E_pierce', 'E_split', 'E_bounce', 'E_return'];
    for (let i = 0; i < ids.length; i++) {
      n += countEffectId(session, ids[i]);
    }
    return n;
  }

  // ==================== 属性结算 ====================
  function computeStats(session) {
    const b = session.baseStats;
    const mul = {
      damage: 0, fireRate: 0, range: 0, projSpeed: 0, moveSpeed: 0,
      aoeRadius: 0, elemDmg: 0, dotDmg: 0, tickRate: 0,
      familiarDmg: 0, familiarRate: 0, familiarMove: 0, familiarRange: 0,
      familiarHealth: 0, familiarSize: 0, familiarDur: 0, familiarSpawnRate: 0,
      thornsDmg: 0
    };
    const add = {
      damagePct: 0, fireRatePct: 0, maxHp: 0, shieldMax: 0, critChance: 0, critDmg: 0,
      dodge: 0, dr: 0, lifeSteal: 0, regen: 0, luck: 0, armorPen: 0, execute: 0,
      projCount: 0, elemPower: 0, familiarCrit: 0, familiarCount: 0,
      familiarInherit: 0, elemInherit: 0, maxDepth: 0
    };
    let cooldownMult = 1.0;
    let maxHpMul = 1.0;
    let enemySpeedMult = 1.0;
    const costExempt = hasOverall(session, 'cost_exempt');
    const costFactor = costExempt ? 0.5 : 1.0;

    // 整体池
    for (let i = 0; i < session.overallList.length; i++) {
      const id = session.overallList[i];
      const item = DATA.OVERALL_ITEMS[id];
      if (!item) continue;

      if (item.stat && item.value !== undefined) {
        const v = item.value;
        switch (item.stat) {
          case 'damage': if (item.mode === 'mul') mul.damage += v; else add.damagePct += v; break;
          case 'fireRate': if (item.mode === 'mul') mul.fireRate += v; else add.fireRatePct += v; break;
          case 'range': mul.range += v; break;
          case 'projSpeed': mul.projSpeed += v; break;
          case 'moveSpeed': mul.moveSpeed += v; break;
          case 'aoeRadius': mul.aoeRadius += v; break;
          case 'elementDamage': mul.elemDmg += v; break;
          case 'dotDamage': mul.dotDmg += v; break;
          case 'tickRate': mul.tickRate += v; break;
          case 'cooldown': cooldownMult *= (1 - v); break;
          case 'maxHp': if (item.mode === 'mul') maxHpMul += v; else add.maxHp += v; break;
          case 'shieldMax': add.shieldMax += v; break;
          case 'critChance': add.critChance += v; break;
          case 'critDamage': add.critDmg += v; break;
          case 'dodge': add.dodge += v; break;
          case 'damageReduction': add.dr += v; break;
          case 'lifeSteal': add.lifeSteal += v; break;
          case 'regen': add.regen += v; break;
          case 'luck': add.luck += v; break;
          case 'armorPen': add.armorPen += v; break;
          case 'execute': add.execute += v; break;
          case 'projCount': add.projCount += v; break;
          case 'thornsDamage': mul.thornsDmg += v; break;
          case 'familiarDamage': mul.familiarDmg += v; break;
          case 'familiarFireRate': mul.familiarRate += v; break;
          case 'familiarMoveSpeed': mul.familiarMove += v; break;
          case 'familiarRange': mul.familiarRange += v; break;
          case 'familiarHealth': mul.familiarHealth += v; break;
          case 'familiarSize': mul.familiarSize += v; break;
          case 'familiarCrit': add.familiarCrit += v; break;
          case 'familiarDuration': mul.familiarDur += v; break;
          case 'familiarCount': add.familiarCount += v; break;
          case 'familiarSpawnRate': mul.familiarSpawnRate += v; break;
          case 'elemInherit': add.elemInherit += v; break;
          case 'familiarInherit': add.familiarInherit += v; break;
          default: break;
        }
      }

      if (item.benefit) {
        if (item.benefit.stat === 'damage') add.damagePct += item.benefit.value;
        if (item.benefit.stat === 'fireRate') add.fireRatePct += item.benefit.value;
      }
      if (item.cost) {
        const cv = item.cost.value * costFactor;
        if (item.cost.stat === 'moveSpeed') mul.moveSpeed += cv;
        if (item.cost.stat === 'cooldown') cooldownMult *= (1 - cv);
        if (item.cost.stat === 'maxHp') maxHpMul += cv;
        if (item.cost.stat === 'enemyMoveSpeed') enemySpeedMult += cv;
      }

      if (id === 'recursion_deep') add.maxDepth += 2;
    }

    // 触发器自带最小效果（隐式 T_hit_0 不提供）
    for (let i = 0; i < session.triggerInstances.length; i++) {
      const ti = session.triggerInstances[i];
      if (ti.implicit) continue;
      const def = DATA.TRIGGERS[ti.triggerId];
      if (!def) continue;
      if (def.dmgAdd) add.damagePct += def.dmgAdd;
      if (def.critChance) add.critChance += def.critChance;
      if (def.dr) add.dr += def.dr;
      if (def.dodge) add.dodge += def.dodge;
      if (def.familiarDmgMult) mul.familiarDmg += def.familiarDmgMult;
      if (def.maxHp) add.maxHp += def.maxHp;
      if (def.fireRateAdd) add.fireRatePct += def.fireRateAdd;
      if (def.elemPowerAdd) add.elemPower += def.elemPowerAdd;
    }

    // 套装激活效果
    const chainLocked = hasOverall(session, 'chain_lock');
    if (session.sets.set_projectile === 'active' && session.currentForm !== 'form_beam') {
      add.projCount += 1;
      mul.projSpeed += 0.30;
    }
    if (session.sets.set_familiar === 'active') {
      add.familiarCount += 1;
      add.familiarInherit += 0.25;
    }
    if (session.sets.set_element === 'active' && !chainLocked) {
      mul.elemDmg += 0.25;
    }
    if (session.sets.set_defense === 'active') {
      add.dr += 0.15;
      add.shieldMax += 30;
    }

    // 双生共鸣数值加成
    if (session.resonances.indexOf('res_crit') !== -1) {
      add.critDmg += 0.15;
    }
    const icdGlobalMult = session.resonances.indexOf('res_overcharge') !== -1 ? 0.8 : 1.0;

    // 乘法上限 2.0（倍率 <= 3.0）
    const capMul = function (x) {
      return 1 + Math.min(C.MULT_SUM_CAP, x);
    };
    const minRate = C.STAT_CAPS.minRateMult;

    const maxHp = Math.max(20, Math.round((b.hp + add.maxHp) * Math.max(minRate, maxHpMul)));
    const dmg = Math.max(1, b.dmg * (capMul(mul.damage) + add.damagePct));
    const fireRate = Math.max(b.fireRate * minRate, b.fireRate * (Math.max(minRate, capMul(mul.fireRate)) + add.fireRatePct));
    const speed = Math.max(b.speed * minRate, b.speed * Math.max(minRate, capMul(mul.moveSpeed)));

    return {
      maxHp: maxHp,
      hp: clamp(session.hp, 0, maxHp),
      dmg: dmg,
      fireRate: fireRate,
      speed: speed,
      projSpeed: b.projSpeed * capMul(mul.projSpeed),
      range: b.range * capMul(mul.range),
      critChance: clamp(b.critChance + add.critChance, 0, C.STAT_CAPS.critChance),
      critDmg: b.critDmg + add.critDmg,
      aoeRadius: b.aoeRadius * capMul(mul.aoeRadius),
      projCount: Math.max(1, b.projCount + add.projCount),
      shieldMax: b.shieldMax + add.shieldMax,
      dodge: clamp(b.dodge + add.dodge, 0, C.STAT_CAPS.dodge),
      dr: clamp(b.dr + add.dr, 0, C.STAT_CAPS.damageReduction),
      lifeSteal: clamp(b.lifeSteal + add.lifeSteal, 0, C.STAT_CAPS.lifeSteal),
      regen: b.regen + add.regen,
      luck: clamp(b.luck + add.luck, 0, C.STAT_CAPS.luck),
      armorPen: clamp(b.armorPen + add.armorPen, 0, C.STAT_CAPS.armorPen),
      execute: clamp(b.execute + add.execute, 0, C.STAT_CAPS.execute),
      elemDmgMult: capMul(mul.elemDmg),
      elemPowerAdd: add.elemPower,
      dotDmgMult: capMul(mul.dotDmg),
      tickRateMult: capMul(mul.tickRate),
      cooldownMult: Math.max(0.2, cooldownMult),
      familiarDmgMult: capMul(mul.familiarDmg),
      familiarRateMult: capMul(mul.familiarRate),
      familiarMoveMult: capMul(mul.familiarMove),
      familiarRangeMult: capMul(mul.familiarRange),
      familiarHealthMult: capMul(mul.familiarHealth),
      familiarSizeMult: capMul(mul.familiarSize),
      familiarDurMult: capMul(mul.familiarDur),
      familiarCritAdd: add.familiarCrit,
      familiarInherit: clamp(b.familiarInherit + add.familiarInherit, 0, C.STAT_CAPS.inherit),
      elemInherit: clamp(b.elemInherit + add.elemInherit, 0, C.STAT_CAPS.elemInherit),
      mainFamiliarCount: add.familiarCount,
      mainFamiliarCap: C.MAIN_FAMILIAR_CAP,
      thornsDmgMult: capMul(mul.thornsDmg),
      maxDepth: Math.min(C.MAX_DEPTH_CAP, C.MAX_DEPTH_DEFAULT + add.maxDepth),
      chainLimit: getChainLimit(session),
      enemySpeedMult: enemySpeedMult,
      costExempt: costExempt,
      icdGlobalMult: icdGlobalMult,
      activeSlotCap: hasOverall(session, 'active_slot_up') ? 3 : 2
    };
  }

  // ==================== 解锁与权重 ====================
  function canBindEffectAnywhere(session, effDef) {
    if (effDef.id === 'E_trigger' && session.combos.length === 0) return false;
    for (let i = 0; i < session.triggerInstances.length; i++) {
      const ti = session.triggerInstances[i];
      const ev = getTriggerEvent(session, ti);
      if (matchEffect(session, effDef, ti) && selectorLegal(effDef.selector, ev)) {
        return true;
      }
    }
    return false;
  }

  function canMountModifierAnywhere(session, modDef) {
    for (let i = 0; i < session.combos.length; i++) {
      const combo = session.combos[i];
      if (combo.modifierInstanceIds.length >= 3) continue;
      let dup = false;
      for (let j = 0; j < combo.modifierInstanceIds.length; j++) {
        const mi = findModifierInst(session, combo.modifierInstanceIds[j]);
        if (mi && mi.modifierId === modDef.id) { dup = true; break; }
      }
      if (dup) continue;
      if (matchModifier(session, modDef, combo)) return true;
    }
    return false;
  }

  function itemUnlocked(session, item) {
    if (!item) return false;
    if (session.exhausted[item.id]) return false;

    const id = item.id;
    const chain = getFullElementChain(session);
    const hasFam = hasFamiliarSource(session);

    // 部件
    if (item.subtype === 'effect') {
      if (countEffectId(session, id) >= (item.maxCopies || 1)) return false;
      return canBindEffectAnywhere(session, item);
    }
    if (item.subtype === 'modifier') {
      return canMountModifierAnywhere(session, item);
    }
    if (item.subtype === 'trigger') {
      if (id === 'T_summon' || id === 'T_familiar_death') return hasFam;
      if (id === 'T_active_use') return session.activeSlots.length > 0;
      if (id === 'T_element_combo') return chain.length >= 2;
      return true;
    }

    // 套装：完整门槛
    if (item.req) {
      const keys = Object.keys(item.req);
      for (let i = 0; i < keys.length; i++) {
        if ((session.tagCounts[keys[i]] || 0) < item.req[keys[i]]) return false;
      }
      return true;
    }

    // 跟班放大器
    if (id.indexOf('familiar_') === 0 && id !== 'familiar_count_up') {
      if (!hasFam) return false;
      if (id === 'familiar_element_copy') return chain.length >= 1;
      if (id === 'familiar_element_echo') return chain.length >= 2;
      if (id === 'familiar_trigger_copy') {
        return session.combos.some(function (c) {
          const t = findTriggerInst(session, c.triggerInstanceId);
          return t && getTriggerEvent(session, t) === 'on_hit';
        });
      }
      return true;
    }

    // 元素 / DoT / 长链
    if (id === 'element_damage_up') return chain.length >= 1 || (session.tagCounts.element || 0) >= 1;
    if (id === 'dot_damage_up' || id === 'tick_rate_up' || id === 'instant_resolve') {
      if (id === 'tick_rate_up' && hasOverall(session, 'instant_resolve')) return false;
      if (id === 'instant_resolve' && hasOverall(session, 'tick_rate_up')) return false;
      return chain.some(function (e) { return e === 'fire' || e === 'poison' || e === 'bleed'; });
    }
    if (id === 'chain_reverse' || id === 'chain_lock' || id === 'stack_share') {
      if (id === 'chain_lock' && (hasOverall(session, 'chain_extend') || hasOverall(session, 'chain_reverse'))) return false;
      if (id === 'chain_reverse' && hasOverall(session, 'chain_lock')) return false;
      return chain.length >= 2;
    }
    if (id === 'chain_extend') {
      if (hasOverall(session, 'chain_lock')) return false;
      return chain.length >= 3;
    }
    if (id === 'time_dilation') return chain.length >= 1;
    if (id === 'cost_exempt') {
      return session.overallList.some(function (x) { return x.indexOf('cost_') === 0 && x !== 'cost_exempt'; });
    }
    if (id === 'active_slot_up') return session.activeSlots.length > 0;
    if (id === 'thorns_damage_up') return hasTriggerId(session, 'T_hurt');
    if (id === 'rule_reverse') {
      return session.combos.some(function (c) {
        const t = findTriggerInst(session, c.triggerInstanceId);
        return t && getTriggerEvent(session, t) === 'on_hit';
      });
    }
    if (id === 'melt_mod') return chain.indexOf('fire') !== -1 && chain.indexOf('ice') !== -1;
    if (id === 'explosive_mod') return chain.indexOf('fire') !== -1 && chain.indexOf('poison') !== -1;
    if (id === 'conduct_mod') return chain.indexOf('ice') !== -1 && chain.indexOf('shock') !== -1;
    if (id === 'chain_mod') return chain.indexOf('shock') !== -1;
    return true;
  }

  function itemWeight(session, item, drawIndex) {
    if (!itemUnlocked(session, item)) return 0;
    if (session.exhausted[item.id] || !item.weight || item.weight <= 0) return 0;
    let w = item.weight;
    const drawn = session.itemsDrawn[item.id] || 0;
    if (item.decay < 1 && drawn > 0) w *= Math.pow(item.decay, drawn);

    // v2.9 连锁效果第二份追投 ×1.8（先于阈值判定）
    const chainChase = ['E_explode', 'E_bounce', 'E_split'];
    if (chainChase.indexOf(item.id) !== -1 && countEffectId(session, item.id) === 1) {
      w *= 1.8;
    }
    if (w < 0.05) return 0;

    // 元素链 tag 加权
    const chain = getFullElementChain(session);
    if (item.tags && item.tags.length && intersect(item.tags, chain)) w *= 1.2;

    // 可拼加成
    if (item.kind === 'part') {
      w *= (drawIndex <= 10 ? 2.0 : 1.5);
    }

    // 幸运只影响低权重件
    if (item.weight <= 0.5) {
      const luck = computeStats(session).luck;
      w *= (1 + 0.1 * luck);
    }

    return w;
  }

  // ==================== 分池三选一 ====================
  function weightedPick(rng, entries) {
    let total = 0;
    for (let i = 0; i < entries.length; i++) total += entries[i].w;
    if (total <= 0) return null;
    let r = rng() * total;
    for (let i = 0; i < entries.length; i++) {
      r -= entries[i].w;
      if (r <= 0) return entries[i];
    }
    return entries[entries.length - 1];
  }

  function getPoolCandidates(session, poolKey) {
    const ids = DATA.POOL_ITEMS[poolKey] || [];
    const drawNum = session.drawIndex + 1;
    const out = [];
    for (let i = 0; i < ids.length; i++) {
      const item = DATA.ITEMS_BY_ID[ids[i]];
      if (!item) continue;
      const w = itemWeight(session, item, drawNum);
      if (w > 0) out.push({ item: item, w: w });
    }
    return out;
  }

  function rollChoices(session) {
    const forcedPool =
      session.drawIndex === 0 ? 'part' :
      (session.drawIndex === 9 || session.drawIndex === 19) ? 'meta' :
      null;

    let chosenPool = null;
    let candidates = [];

    if (forcedPool) {
      candidates = getPoolCandidates(session, forcedPool);
      if (candidates.length > 0) chosenPool = forcedPool;
    }

    if (!chosenPool) {
      const poolEntries = [];
      for (let i = 0; i < DATA.POOLS.length; i++) {
        const pk = DATA.POOLS[i];
        if (pk === 'form' && session.formPoolPicks >= C.FORM_POOL_LIMIT) continue;
        const cands = getPoolCandidates(session, pk);
        if (cands.length === 0) continue;
        poolEntries.push({ pool: pk, w: DATA.POOL_WEIGHTS[pk] || 0.05, cands: cands });
      }
      const picked = weightedPick(session.rng, poolEntries);
      if (!picked) {
        return { pool: 'stat', poolName: DATA.POOL_NAMES.stat || '数值', items: [] };
      }
      chosenPool = picked.pool;
      candidates = picked.cands;
    }

    // 不放回抽 3 张
    const pool = candidates.slice();
    const chosen = [];

    // 首抽保证至少 1 张效果原子
    if (session.drawIndex === 0 && chosenPool === 'part') {
      const effOnly = pool.filter(function (e) { return e.item.subtype === 'effect'; });
      const first = weightedPick(session.rng, effOnly);
      if (first) {
        chosen.push(first.item);
        pool.splice(pool.indexOf(first), 1);
      }
    }

    while (chosen.length < 3 && pool.length > 0) {
      const p = weightedPick(session.rng, pool);
      if (!p) break;
      chosen.push(p.item);
      pool.splice(pool.indexOf(p), 1);
    }

    return {
      pool: chosenPool,
      poolName: DATA.POOL_NAMES[chosenPool] || chosenPool,
      items: chosen
    };
  }

  // ==================== 拼装与获牌 ====================
  function tryMountModifier(session, modInst) {
    const modDef = DATA.MODIFIERS[modInst.modifierId];
    if (!modDef) return null;
    const cands = [];
    for (let i = 0; i < session.combos.length; i++) {
      const c = session.combos[i];
      if (c.modifierInstanceIds.length >= 3) continue;
      let dup = false;
      for (let j = 0; j < c.modifierInstanceIds.length; j++) {
        const mi = findModifierInst(session, c.modifierInstanceIds[j]);
        if (mi && mi.modifierId === modInst.modifierId) { dup = true; break; }
      }
      if (dup) continue;
      if (matchModifier(session, modDef, c)) cands.push(c);
    }
    if (!cands.length) return null;
    cands.sort(function (a, b) {
      return (a.modifierInstanceIds.length - b.modifierInstanceIds.length) || (a.order - b.order);
    });
    cands[0].modifierInstanceIds.push(modInst.instanceId);
    return cands[0];
  }

  function tryBindEffect(session, effInst) {
    const effDef = DATA.EFFECTS[effInst.effectId];
    if (!effDef) return null;
    const bindCounts = {};
    for (let i = 0; i < session.combos.length; i++) {
      const tid = session.combos[i].triggerInstanceId;
      bindCounts[tid] = (bindCounts[tid] || 0) + 1;
    }

    const explicitCands = [];
    for (let i = 0; i < session.triggerInstances.length; i++) {
      const ti = session.triggerInstances[i];
      if (ti.implicit) continue;
      const ev = getTriggerEvent(session, ti);
      if (matchEffect(session, effDef, ti) && selectorLegal(effDef.selector, ev)) {
        explicitCands.push(ti);
      }
    }
    let chosenTrig = null;
    if (explicitCands.length > 0) {
      explicitCands.sort(function (a, b) {
        return ((bindCounts[a.instanceId] || 0) - (bindCounts[b.instanceId] || 0)) || (a.order - b.order);
      });
      chosenTrig = explicitCands[0];
    } else {
      const implicit = findTriggerInst(session, 'T_hit_0');
      if (implicit && matchEffect(session, effDef, implicit) && selectorLegal(effDef.selector, getTriggerEvent(session, implicit))) {
        chosenTrig = implicit;
      }
    }
    if (!chosenTrig) return null;

    const combo = {
      id: 'combo_' + (session.nextSeq++),
      triggerInstanceId: chosenTrig.instanceId,
      effectInstanceId: effInst.instanceId,
      modifierInstanceIds: [],
      enabled: true,
      nextReadyAt: 0,
      order: session.nextSeq
    };
    session.combos.push(combo);
    return combo;
  }

  function retryPending(session) {
    for (let i = session.pendingEffects.length - 1; i >= 0; i--) {
      const eff = findEffectInst(session, session.pendingEffects[i]);
      if (eff && tryBindEffect(session, eff)) {
        session.pendingEffects.splice(i, 1);
      }
    }
    for (let i = session.pendingModifiers.length - 1; i >= 0; i--) {
      const mod = findModifierInst(session, session.pendingModifiers[i]);
      if (mod && tryMountModifier(session, mod)) {
        session.pendingModifiers.splice(i, 1);
      }
    }
  }

  function appendElementToChain(session, elemId) {
    if (!elemId || hasOverall(session, 'chain_lock')) return;
    session.elementChain.push(elemId);
    const limit = getChainLimit(session);
    while (session.elementChain.length > limit) session.elementChain.shift();
  }

  function acquireItem(session, itemId, options) {
    const item = DATA.ITEMS_BY_ID[itemId];
    if (!item) return null;
    const opts = options || {};
    session.drawIndex += 1;
    session.itemsDrawn[itemId] = (session.itemsDrawn[itemId] || 0) + 1;
    if (opts.pool === 'form') session.formPoolPicks += 1;
    if (item.exhaust) session.exhausted[itemId] = true;

    let boundComboId = null;
    let migratedComboId = null;

    if (item.subtype === 'trigger') {
      const inst = {
        instanceId: itemId + '_' + (session.nextSeq++),
        triggerId: itemId,
        order: session.nextSeq,
        implicit: false
      };
      session.triggerInstances.push(inst);
      addTags(session, item.tags, 1);

      // v2.8 自动迁移（跳过稀疏/被动触发器）
      if (DATA.SPARSE_TRIGGERS.indexOf(itemId) === -1) {
        const ev = getTriggerEvent(session, inst);
        for (let i = 0; i < session.combos.length; i++) {
          const c = session.combos[i];
          if (c.triggerInstanceId !== 'T_hit_0') continue;
          const eff = findEffectInst(session, c.effectInstanceId);
          const effDef = eff ? DATA.EFFECTS[eff.effectId] : null;
          if (effDef && matchEffect(session, effDef, inst) && selectorLegal(effDef.selector, ev)) {
            c.triggerInstanceId = inst.instanceId;
            c.nextReadyAt = 0;
            migratedComboId = c.id;
            break;
          }
        }
      }
      retryPending(session);
    } else if (item.subtype === 'effect') {
      const inst = {
        instanceId: itemId + '_' + (session.nextSeq++),
        effectId: itemId,
        order: session.nextSeq,
        elementChoice: opts.elementChoice || (item.elementChoice ? 'fire' : undefined),
        spawnKind: opts.spawnKind || (item.spawnChoice ? 'main' : undefined),
        targetComboId: opts.targetComboId || null
      };
      if (itemId === 'E_trigger' && !inst.targetComboId && session.combos.length > 0) {
        inst.targetComboId = session.combos[0].id;
      }
      session.effectInstances.push(inst);
      addTags(session, item.tags, 1);
      if (inst.elementChoice) addTags(session, [inst.elementChoice], 1);
      if (countEffectId(session, itemId) >= (item.maxCopies || 1)) {
        session.exhausted[itemId] = true;
      }
      const combo = tryBindEffect(session, inst);
      if (combo) {
        boundComboId = combo.id;
        retryPending(session);
      } else {
        session.pendingEffects.push(inst.instanceId);
      }
    } else if (item.subtype === 'modifier') {
      const inst = {
        instanceId: itemId + '_' + (session.nextSeq++),
        modifierId: itemId,
        order: session.nextSeq
      };
      session.modifierInstances.push(inst);
      addTags(session, item.tags, 1);
      const combo = tryMountModifier(session, inst);
      if (!combo) session.pendingModifiers.push(inst.instanceId);
      else boundComboId = combo.id;
    } else {
      // 整体池
      if (itemId.indexOf('_attach') !== -1) {
        const elem = itemId.replace('_attach', '');
        session.overallList.push(itemId);
        addTags(session, item.tags, 1);
        appendElementToChain(session, elem);
      } else if (itemId.indexOf('set_') === 0) {
        session.sets[itemId] = 'active';
        session.overallList.push(itemId);
      } else if (itemId.indexOf('form_') === 0) {
        if (session.currentForm && DATA.OVERALL_ITEMS[session.currentForm]) {
          addTags(session, DATA.OVERALL_ITEMS[session.currentForm].tags, -1);
        }
        session.currentForm = itemId;
        addTags(session, item.tags, 1);
      } else if (itemId.indexOf('active_') === 0 && itemId !== 'active_slot_up') {
        const cap = hasOverall(session, 'active_slot_up') ? 3 : 2;
        const maxCharge = Math.max(1, (item.chargeRooms || 3) - (session.sets.set_active === 'active' ? 1 : 0));
        const slotObj = { id: itemId, charge: maxCharge, maxCharge: maxCharge };
        if (session.activeSlots.length < cap) {
          session.activeSlots.push(slotObj);
          addTags(session, item.tags, 1);
        } else if (typeof opts.replaceSlot === 'number' && session.activeSlots[opts.replaceSlot]) {
          const old = DATA.OVERALL_ITEMS[session.activeSlots[opts.replaceSlot].id];
          if (old) addTags(session, old.tags, -1);
          session.activeSlots[opts.replaceSlot] = slotObj;
          addTags(session, item.tags, 1);
        }
      } else {
        session.overallList.push(itemId);
        addTags(session, item.tags, 1);
        if (itemId === 'max_health_up') {
          session.hp += item.value || 20;
        } else if (itemId === 'shield_up') {
          session.shield += item.value || 15;
        }
      }
    }

    const res = evaluateResonancesAndSynergies(session);
    return {
      acquired: item,
      newResonances: res.newResonances,
      newSynergies: res.newSynergies,
      boundComboId: boundComboId,
      migratedComboId: migratedComboId
    };
  }

  function skipReward(session) {
    session.drawIndex += 1;
    return { skipped: true };
  }

  function rebindEffect(session, comboId, newTriggerInstanceId) {
    const combo = findCombo(session, comboId);
    const trig = findTriggerInst(session, newTriggerInstanceId);
    if (!combo || !trig) return false;
    const eff = findEffectInst(session, combo.effectInstanceId);
    const effDef = eff ? DATA.EFFECTS[eff.effectId] : null;
    if (!effDef) return false;
    const ev = getTriggerEvent(session, trig);
    if (!matchEffect(session, effDef, trig) || !selectorLegal(effDef.selector, ev)) return false;
    combo.triggerInstanceId = trig.instanceId;
    combo.nextReadyAt = 0;
    return true;
  }

  function toggleCombo(session, comboId) {
    const combo = findCombo(session, comboId);
    if (!combo) return false;
    combo.enabled = !combo.enabled;
    return combo.enabled;
  }

  function getComboStats(session, combo) {
    const trig = findTriggerInst(session, combo.triggerInstanceId);
    const eff = findEffectInst(session, combo.effectInstanceId);
    const tDef = trig ? DATA.TRIGGERS[trig.triggerId] : null;
    const eDef = eff ? DATA.EFFECTS[eff.effectId] : null;
    let cdCount = 0;
    let dmgMult = 1.0;
    let rangeMult = 1.0;
    let extraTarget = 0;
    let extraResolve = session.sets.set_trigger === 'active' ? 0.20 : 0;
    let durationMult = hasOverall(session, 'time_dilation') ? 1.5 : 1.0;
    let elemValueMult = 1.0;
    let chainDepthBonus = 0;
    let hasEcho = false;

    for (let i = 0; i < combo.modifierInstanceIds.length; i++) {
      const mi = findModifierInst(session, combo.modifierInstanceIds[i]);
      if (!mi) continue;
      switch (mi.modifierId) {
        case 'M_cooldown_down': cdCount++; break;
        case 'M_damage_up': dmgMult *= 1.15; break;
        case 'M_range': rangeMult *= 1.2; break;
        case 'M_extra_target': extraTarget += 1; break;
        case 'M_chance_up': extraResolve += 0.10; break;
        case 'M_duration_up': durationMult *= 1.3; break;
        case 'M_value_up': elemValueMult *= 1.1; break;
        case 'M_chain_depth': chainDepthBonus += 1; break;
        case 'M_double_trigger': hasEcho = true; break;
        default: break;
      }
    }
    if (session.sets.set_trigger === 'active') dmgMult *= 1.25;

    const baseIcd = (tDef ? tDef.baseIcd : 0.3) * (eDef ? eDef.icdMult : 1.0);
    const st = computeStats(session);
    const rawIcd = baseIcd === 0 ? 0 : Math.max(C.MIN_ICD, baseIcd * Math.pow(0.9, cdCount));
    const icd = rawIcd * (hasOverall(session, 'time_dilation') ? 1.5 : 1.0) * st.icdGlobalMult *
      (eff && eff.effectId === 'E_spawn' ? (session.sets.set_familiar_swarm === 'active' ? 0.7 : 1.0) : 1.0);

    return {
      icd: icd,
      dmgMult: dmgMult,
      rangeMult: rangeMult,
      extraTarget: extraTarget,
      extraResolveChance: Math.min(1.0, extraResolve),
      durationMult: durationMult,
      elemValueMult: elemValueMult,
      chainDepthBonus: chainDepthBonus,
      hasEcho: hasEcho
    };
  }

  function getComboIcd(session, combo) {
    return getComboStats(session, combo).icd;
  }

  function getSetStatuses(session) {
    const out = [];
    const keys = Object.keys(DATA.OVERALL_ITEMS);
    for (let i = 0; i < keys.length; i++) {
      const id = keys[i];
      if (id.indexOf('set_') !== 0) continue;
      const item = DATA.OVERALL_ITEMS[id];
      const counts = {};
      let met = true;
      const rKeys = Object.keys(item.req);
      for (let j = 0; j < rKeys.length; j++) {
        const t = rKeys[j];
        counts[t] = session.tagCounts[t] || 0;
        if (counts[t] < item.req[t]) met = false;
      }
      const status = session.sets[id] === 'active' ? 'active' : (met ? 'ready' : 'locked');
      out.push({ id: id, name: item.name, desc: item.desc, status: status, req: item.req, counts: counts });
    }
    return out;
  }

  // ==================== 双生共鸣 & 两两协同 ====================
  function evaluateResonancesAndSynergies(session) {
    const newSynergies = [];
    for (let i = 0; i < DATA.SYNERGIES.length; i++) {
      const syn = DATA.SYNERGIES[i];
      if (session.synergies.indexOf(syn.id) !== -1) continue;
      if (hasEffectId(session, syn.req[0]) && hasEffectId(session, syn.req[1])) {
        session.synergies.push(syn.id);
        newSynergies.push(syn);
      }
    }

    const newResonances = [];
    const rem = C.RESONANCE_LIMIT - session.resonances.length;
    if (rem > 0) {
      const chain = getFullElementChain(session);
      const attackTags = getCurrentAttackTags(session);
      const hasCritCombo = session.combos.some(function (c) {
        const t = findTriggerInst(session, c.triggerInstanceId);
        return t && t.triggerId === 'T_crit';
      });
      const eligible = [];
      for (let i = 0; i < DATA.RESONANCES.length; i++) {
        const r = DATA.RESONANCES[i];
        if (session.resonances.indexOf(r.id) !== -1) continue;
        const cond = r.cond || {};
        let ok = true;
        if (cond.chain_len_min && chain.length < cond.chain_len_min) ok = false;
        if (ok && cond.chain_has) {
          for (let j = 0; j < cond.chain_has.length; j++) {
            if (chain.indexOf(cond.chain_has[j]) === -1) { ok = false; break; }
          }
        }
        if (ok && cond.attack_projectile && attackTags.indexOf('projectile') === -1) ok = false;
        if (ok && cond.on_crit_combo && !hasCritCombo) ok = false;
        if (ok && cond.tags) {
          const tKeys = Object.keys(cond.tags);
          for (let j = 0; j < tKeys.length; j++) {
            if (!hasTag(session, tKeys[j], cond.tags[tKeys[j]])) { ok = false; break; }
          }
        }
        if (ok && cond.has_trigger) {
          for (let j = 0; j < cond.has_trigger.length; j++) {
            if (!hasTriggerId(session, cond.has_trigger[j])) { ok = false; break; }
          }
        }
        if (ok && cond.passives_min && countProjPassives(session) < cond.passives_min) ok = false;
        if (ok && cond.active_min && session.activeSlots.length < cond.active_min) ok = false;
        if (ok && cond.combos_min && session.combos.length < cond.combos_min) ok = false;
        if (ok) eligible.push(r);
      }
      // 随机挑选至多 rem 个
      while (newResonances.length < rem && eligible.length > 0) {
        const idx = Math.floor(session.rng() * eligible.length);
        const picked = eligible.splice(idx, 1)[0];
        session.resonances.push(picked.id);
        newResonances.push(picked);
      }
    }

    return { newResonances: newResonances, newSynergies: newSynergies };
  }

  // ==================== 元素链结算 ====================
  function evaluateChainFinal(chain, reversed) {
    if (!chain || chain.length < 3) return null;
    const seq = reversed ? chain.slice().reverse() : chain;
    if (seq.length === 3) {
      const seqKey = seq.join('-');
      if (DATA.SEQ_FINALS[seqKey]) {
        return { kind: 'seq', data: DATA.SEQ_FINALS[seqKey] };
      }
    }
    const u = uniq(chain).sort();
    if (u.length >= 4 && DATA.COLLECTION_FINALS['fire+ice+poison+shock'] &&
      u.indexOf('fire') !== -1 && u.indexOf('ice') !== -1 && u.indexOf('poison') !== -1 && u.indexOf('shock') !== -1) {
      return { kind: 'collection', data: DATA.COLLECTION_FINALS['fire+ice+poison+shock'] };
    }
    const tri = ['fire+ice+poison', 'fire+ice+shock', 'fire+poison+shock', 'ice+poison+shock'];
    for (let i = 0; i < tri.length; i++) {
      const parts = tri[i].split('+');
      if (parts.every(function (p) { return u.indexOf(p) !== -1; })) {
        return { kind: 'collection', data: DATA.COLLECTION_FINALS[tri[i]] };
      }
    }
    if (u.length >= 3) {
      return { kind: 'collection', data: DATA.COLLECTION_FINALS.other };
    }
    return null;
  }

  function resolveElementChain(session, target, ctx, applyCallback) {
    const chain = getFullElementChain(session);
    const n = chain.length;
    if (n < 2) return { reactions: [], final: null, strength: 1.0 };
    const reversed = hasOverall(session, 'chain_reverse');
    const c = hasOverall(session, 'chain_extend') ? 0.09 : 0.15;
    const strength = n <= 2 ? 1.0 : 1.0 / (1 + c * (n - 2));
    const finalInfo = evaluateChainFinal(chain, reversed);

    const pairs = [];
    for (let i = 0; i < n - 1; i++) pairs.push([chain[i], chain[i + 1]]);
    if (reversed) pairs.reverse();

    const reactions = [];
    for (let i = 0; i < pairs.length; i++) {
      const r = DATA.lookupReaction(pairs[i][0], pairs[i][1]);
      if (!r) continue;
      let bonus = 0;
      if (r.bonusState && target && target.states && target.states[r.bonusState] > 0) {
        bonus += r.bonusPct || 0.2;
      }
      let finalMult = 1.0;
      let rangeMult = 1.0;
      if (finalInfo) {
        if (finalInfo.kind === 'seq') {
          if (finalInfo.data.targetTag === r.tag) {
            finalMult *= (finalInfo.data.mult || 1.0);
            if (finalInfo.data.rangeBonus) rangeMult += finalInfo.data.rangeBonus;
          }
        } else {
          if (finalInfo.data.reactionMult) finalMult *= finalInfo.data.reactionMult;
          if (finalInfo.data.rangeMult) rangeMult *= finalInfo.data.rangeMult;
        }
      }
      // 配对修饰器与双生共鸣
      if (r.tag === 'melt') {
        if (hasOverall(session, 'melt_mod')) finalMult *= 2.0;
        if (session.resonances.indexOf('res_melt') !== -1) finalMult *= 1.3;
      }
      if (r.tag === 'explosive') {
        if (hasOverall(session, 'explosive_mod')) rangeMult *= 1.5;
        if (session.resonances.indexOf('res_burn') !== -1) finalMult *= 1.3;
      }
      if (r.tag === 'conduct') {
        if (hasOverall(session, 'conduct_mod')) rangeMult *= 1.5;
        if (session.resonances.indexOf('res_shock') !== -1) finalMult *= 1.4;
      }
      const mult = (r.baseCoef || 0.5) * (1 + bonus) * strength * finalMult;
      reactions.push({ reaction: r, mult: mult, rangeMult: rangeMult });
      if (applyCallback) applyCallback(r, mult, rangeMult, target, ctx);
    }

    return { reactions: reactions, final: finalInfo, strength: strength };
  }

  // ==================== 事件广播 & 预兆保底 ====================
  function selectTargets(combo, event, combatCtx) {
    const enemies = combatCtx.getEnemies ? combatCtx.getEnemies() : [];
    const alive = enemies.filter(function (e) { return !e.dead && e.hp > 0; });
    const player = combatCtx.getPlayer ? combatCtx.getPlayer() : null;
    const fams = combatCtx.getFamiliars ? combatCtx.getFamiliars() : [];
    const sel = combo.selector || 'S_self';

    switch (sel) {
      case 'S_self': return player ? [player] : [{}];
      case 'S_hit_target':
        if (event.target && !event.target.dead) return [event.target];
        return event.attacker ? [event.attacker] : [];
      case 'S_nearby': {
        const px = event.position ? event.position.x : (player ? player.x : 0);
        const py = event.position ? event.position.y : (player ? player.y : 0);
        const rad = (combatCtx.nearbyRadius || 150) * (combo._rangeMult || 1);
        return alive.filter(function (e) {
          const dx = e.x - px, dy = e.y - py;
          return dx * dx + dy * dy <= rad * rad;
        });
      }
      case 'S_chain':
        if (!alive.length) return [];
        if (event.target && !event.target.dead) return [event.target];
        return [alive[0]];
      case 'S_all_screen': return alive;
      case 'S_familiars': return fams.filter(function (f) { return !f.isMicro; });
      case 'S_micro': return fams.filter(function (f) { return f.isMicro; });
      case 'S_death_pos': return event.position ? [{ x: event.position.x, y: event.position.y, isPos: true }] : [];
      case 'S_random_debuff': {
        const d = alive.filter(function (e) { return e.states && Object.keys(e.states).length > 0; });
        return d.length ? [d[Math.floor(Math.random() * d.length)]] : [];
      }
      case 'S_projectile': return event.projectile ? [event.projectile] : (event.target ? [event.target] : []);
      default: return [];
    }
  }

  function broadcast(session, event, depth, maxDepth, combatCtx, existingCtx) {
    const st = computeStats(session);
    const md = Math.min(C.MAX_DEPTH_CAP, maxDepth || st.maxDepth);
    const d = depth || 1;
    if (d > md) return;

    const ctx = existingCtx || {
      eventId: session.nextSeq++,
      depth: d,
      maxDepth: md,
      triggered: {}
    };
    const now = combatCtx.now || 0;

    // 连续命中计数器（T_consecutive）
    if (event.kind === 'on_hit' && !existingCtx) {
      if (now - session.lastHitTime > 2.0) session.consecutiveHits = 0;
      session.consecutiveHits += 1;
      session.lastHitTime = now;
    }

    for (let i = 0; i < session.combos.length; i++) {
      const combo = session.combos[i];
      if (!combo.enabled) continue;
      if (ctx.triggered[combo.id]) continue;
      if (now < combo.nextReadyAt) continue;

      const trig = findTriggerInst(session, combo.triggerInstanceId);
      const eff = findEffectInst(session, combo.effectInstanceId);
      if (!trig || !eff) continue;
      const tDef = DATA.TRIGGERS[trig.triggerId];
      const eDef = DATA.EFFECTS[eff.effectId];
      if (!tDef || !eDef) continue;

      const evKind = getTriggerEvent(session, trig);
      if (evKind !== '*' && evKind !== event.kind) continue;

      // 条件触发器
      if (tDef.cond === 'consecutive5' && session.consecutiveHits < 5) continue;
      if (tDef.cond === 'lowHp40' && session.hp >= st.maxHp * 0.40) continue;

      if (!selectorLegal(eDef.selector, event.kind)) continue;

      const cStats = getComboStats(session, combo);
      let targets = selectTargets({ selector: eDef.selector, _rangeMult: cStats.rangeMult }, event, combatCtx);
      if (!targets || targets.length === 0) continue;

      const cap = Math.min(C.MAX_TARGETS_CAP, C.MAX_TARGETS_DEFAULT + cStats.extraTarget);
      if (targets.length > cap) targets = targets.slice(0, cap);

      ctx.triggered[combo.id] = true;
      combo.nextReadyAt = now + cStats.icd;

      if (combatCtx.applyComboEffect) {
        for (let j = 0; j < targets.length; j++) {
          combatCtx.applyComboEffect(combo, eff, tDef, targets[j], ctx, cStats, 1.0, event);
        }
        // 额外结算
        if (cStats.extraResolveChance > 0 && session.rng() < cStats.extraResolveChance) {
          for (let j = 0; j < targets.length; j++) {
            combatCtx.applyComboEffect(combo, eff, tDef, targets[j], ctx, cStats, 1.0, event);
          }
        }
        // 延迟回响（M_double_trigger）
        if (cStats.hasEcho) {
          session.echoQueue.push({
            at: now + 1.0,
            comboId: combo.id,
            targets: targets.slice(),
            event: event,
            maxDepth: Math.min(C.MAX_DEPTH_CAP, Math.max(ctx.maxDepth, 3 + cStats.chainDepthBonus))
          });
        }
      }
    }
  }

  function tickEchoes(session, now, combatCtx) {
    if (!session.echoQueue.length) return;
    for (let i = session.echoQueue.length - 1; i >= 0; i--) {
      const item = session.echoQueue[i];
      if (now < item.at) continue;
      session.echoQueue.splice(i, 1);
      const combo = findCombo(session, item.comboId);
      if (!combo || !combo.enabled) continue;
      const trig = findTriggerInst(session, combo.triggerInstanceId);
      const eff = findEffectInst(session, combo.effectInstanceId);
      if (!trig || !eff) continue;
      const tDef = DATA.TRIGGERS[trig.triggerId];
      const cStats = getComboStats(session, combo);
      const fakeCtx = { eventId: session.nextSeq++, depth: 1, maxDepth: item.maxDepth, triggered: {} };
      if (combatCtx.applyComboEffect) {
        for (let j = 0; j < item.targets.length; j++) {
          const t = item.targets[j];
          if (t && !t.dead) {
            combatCtx.applyComboEffect(combo, eff, tDef, t, fakeCtx, cStats, 0.7, item.event);
          }
        }
      }
    }
  }

  function pityConditionalCombos(session, combatCtx) {
    const now = combatCtx.now || 0;
    let count = 0;
    const player = combatCtx.getPlayer ? combatCtx.getPlayer() : { x: 480, y: 300 };
    for (let i = 0; i < session.combos.length; i++) {
      const combo = session.combos[i];
      if (!combo.enabled) continue;
      const trig = findTriggerInst(session, combo.triggerInstanceId);
      if (!trig || DATA.PITY_TRIGGERS.indexOf(trig.triggerId) === -1) continue;
      const eff = findEffectInst(session, combo.effectInstanceId);
      const tDef = DATA.TRIGGERS[trig.triggerId];
      const eDef = eff ? DATA.EFFECTS[eff.effectId] : null;
      if (!eff || !tDef || !eDef) continue;

      const cStats = getComboStats(session, combo);
      const enemies = combatCtx.getEnemies ? combatCtx.getEnemies().filter(function (e) { return !e.dead; }) : [];
      const fallbackTargets = enemies.length ? [enemies[0]] : [player];
      const targets = (eDef.selector === 'S_self' || eDef.selector === 'S_familiars' || eDef.selector === 'S_micro')
        ? [player]
        : fallbackTargets;
      const ctx = { eventId: session.nextSeq++, depth: 1, maxDepth: computeStats(session).maxDepth, triggered: {}, isPity: true };
      if (combatCtx.applyComboEffect) {
        for (let j = 0; j < targets.length; j++) {
          combatCtx.applyComboEffect(combo, eff, tDef, targets[j], ctx, cStats, 1.0, {
            kind: 'pity',
            position: { x: player.x, y: player.y },
            target: targets[j]
          });
        }
      }
      combo.nextReadyAt = now + cStats.icd;
      count++;
    }
    return count;
  }

  const Engine = {
    mulberry32: mulberry32,
    createSession: createSession,
    getCurrentAttackTags: getCurrentAttackTags,
    getTriggerEvent: getTriggerEvent,
    getTriggerEffectiveTags: getTriggerEffectiveTags,
    selectorLegal: selectorLegal,
    matchEffect: matchEffect,
    matchModifier: matchModifier,
    hasFamiliarSource: hasFamiliarSource,
    hasEffectId: hasEffectId,
    hasOverall: hasOverall,
    getChainLimit: getChainLimit,
    getFullElementChain: getFullElementChain,
    computeStats: computeStats,
    itemUnlocked: itemUnlocked,
    itemWeight: itemWeight,
    rollChoices: rollChoices,
    acquireItem: acquireItem,
    skipReward: skipReward,
    rebindEffect: rebindEffect,
    toggleCombo: toggleCombo,
    getComboStats: getComboStats,
    getComboIcd: getComboIcd,
    getSetStatuses: getSetStatuses,
    evaluateResonancesAndSynergies: evaluateResonancesAndSynergies,
    evaluateChainFinal: evaluateChainFinal,
    resolveElementChain: resolveElementChain,
    broadcast: broadcast,
    tickEchoes: tickEchoes,
    pityConditionalCombos: pityConditionalCombos,
    findTriggerInst: findTriggerInst,
    findEffectInst: findEffectInst,
    findModifierInst: findModifierInst,
    findCombo: findCombo
  };

  RG.Engine = Engine;
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
})(typeof window !== 'undefined' ? window : globalThis);
