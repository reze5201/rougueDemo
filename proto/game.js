/**
 * 部件化 Buff 系统 v3.0 · 2D 俯视角战斗循环与 Canvas 渲染
 */
(function (root) {
  const RG = (root.RG = root.RG || {});
  const DATA = RG.DATA;
  const Engine = RG.Engine;

  const W = 960;
  const H = 600;
  const PAD = 34;

  function dist(ax, ay, bx, by) {
    return Math.hypot(bx - ax, by - ay);
  }
  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }
  function angleTo(ax, ay, bx, by) {
    return Math.atan2(by - ay, bx - ax);
  }
  function rand(a, b) {
    return a + Math.random() * (b - a);
  }

  function createGame(canvas, callbacks) {
    const ctx = canvas.getContext('2d');
    const cb = callbacks || {};

    let rafId = 0;
    let lastTs = 0;
    let hudTimer = 0;
    let destroyed = false;

    let phase = 'title'; // title | playing | reward | gameover | victory
    let paused = false;
    let session = Engine.createSession(Date.now() & 0xfffffff, { maxRooms: 12 });
    let now = 0;
    let shake = 0;
    let timeStopTimer = 0;
    let invulnTimer = 0;
    let blockTimer = 0;
    let dashTimer = 0;
    let dashCd = 0;
    let dashDx = 0;
    let dashDy = 0;
    let fireTimer = 0;
    let orbitAngle = 0;
    let orbitTick = 0;
    let kills = 0;
    let totalDmg = 0;
    let nextEid = 1;

    const player = { x: W / 2, y: H / 2, r: 15, flash: 0, afterimages: [] };
    const mouse = { x: W / 2 + 120, y: H / 2, down: false };
    const keys = {};

    let enemies = [];
    let pBullets = [];
    let eBullets = [];
    let familiars = [];
    let particles = [];
    let rings = [];
    let beams = [];
    let floats = [];
    let banners = [];

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();

    function hasSyn(id) {
      return session.synergies.indexOf(id) !== -1;
    }
    function hasRes(id) {
      return session.resonances.indexOf(id) !== -1;
    }
    function hasEff(id) {
      return Engine.hasEffectId(session, id);
    }

    function pushBanner(text, color) {
      banners.push({ text: text, color: color || '#ffd93d', life: 2.6, maxLife: 2.6 });
      if (banners.length > 4) banners.shift();
      if (cb.onBanner) cb.onBanner(text, color);
    }

    function addFloat(x, y, text, color, size) {
      floats.push({
        x: x + rand(-8, 8),
        y: y + rand(-6, 4),
        vy: -42 - rand(0, 18),
        text: text,
        color: color || '#ffffff',
        size: size || 13,
        life: 0.72,
        maxLife: 0.72
      });
    }

    function addRing(x, y, maxR, color, life) {
      rings.push({ x: x, y: y, r: 8, maxR: maxR, color: color || '#ff8c42', life: life || 0.28, maxLife: life || 0.28 });
    }

    function burstParticles(x, y, color, count, speed) {
      const n = Math.min(count || 8, 22);
      for (let i = 0; i < n; i++) {
        const a = rand(0, Math.PI * 2);
        const sp = rand(40, speed || 180);
        particles.push({
          x: x, y: y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          r: rand(2, 4.5),
          color: color || '#ffd93d',
          life: rand(0.22, 0.48),
          maxLife: 0.48
        });
      }
    }

    function findNearestEnemy(x, y, exclude) {
      let best = null;
      let bestD = Infinity;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.dead || e === exclude) continue;
        const d = dist(x, y, e.x, e.y);
        if (d < bestD) { bestD = d; best = e; }
      }
      return best;
    }

    // ==================== 房间与敌人 ====================
    function spawnEnemy(type, x, y) {
      const st = Engine.computeStats(session);
      const scale = 1 + (session.room - 1) * 0.28;
      let hp = 42 * scale, r = 15, spd = 88, dmg = 10, color = '#e94f5f', shootCd = 2.4;
      if (type === 'shooter') {
        hp = 34 * scale; r = 14; spd = 62; dmg = 9; color = '#a855f7'; shootCd = rand(1.1, 2.2);
      } else if (type === 'tank') {
        hp = 96 * scale; r = 21; spd = 56; dmg = 15; color = '#f59e0b';
      } else if (type === 'boss') {
        hp = 320 * scale; r = 34; spd = 66; dmg = 18; color = '#ff3864'; shootCd = 1.4;
      }
      enemies.push({
        id: nextEid++,
        type: type,
        x: x, y: y, r: r,
        hp: hp, maxHp: hp,
        spd: spd * st.enemySpeedMult,
        dmg: dmg,
        color: color,
        flash: 0,
        shootTimer: shootCd,
        dashTimer: 3.5,
        dashVx: 0, dashVy: 0,
        stunTimer: 0,
        dotTimer: 0,
        states: {}, // { stateName: remainingSec }
        dead: false
      });
    }

    function spawnRoomEnemies() {
      enemies = [];
      pBullets = [];
      eBullets = [];
      beams = [];
      const room = session.room;
      const isBoss = room % 5 === 0;
      if (isBoss) {
        spawnEnemy('boss', W / 2, 140);
        pushBanner('BOSS 房！第 ' + room + ' 房', '#ff3864');
      }
      const count = isBoss ? 3 : Math.min(14, 4 + Math.floor(room * 1.1));
      for (let i = 0; i < count; i++) {
        let ex, ey, tries = 0;
        do {
          ex = rand(PAD + 30, W - PAD - 30);
          ey = rand(PAD + 30, H - PAD - 30);
          tries++;
        } while (dist(ex, ey, player.x, player.y) < 170 && tries < 20);
        const roll = Math.random();
        const type = (room >= 2 && roll < 0.28) ? 'shooter' : (room >= 3 && roll < 0.45) ? 'tank' : 'chaser';
        spawnEnemy(type, ex, ey);
      }
    }

    function getCombatCtx() {
      return {
        now: now,
        nearbyRadius: Engine.computeStats(session).aoeRadius * 2.1,
        getEnemies: function () { return enemies; },
        getPlayer: function () { return player; },
        getFamiliars: function () { return familiars; },
        applyComboEffect: applyComboEffect
      };
    }

    function syncPermanentFamiliars() {
      const st = Engine.computeStats(session);
      const want = Math.min(st.mainFamiliarCap, st.mainFamiliarCount);
      let current = 0;
      for (let i = 0; i < familiars.length; i++) {
        if (!familiars[i].isMicro && familiars[i].permanent) current++;
      }
      while (current < want) {
        spawnFamiliar('main', true, 9999);
        current++;
      }
    }

    function enterRoom() {
      player.x = W / 2;
      player.y = H / 2 + 40;
      const st = Engine.computeStats(session);
      session.hp = Math.min(st.maxHp, session.hp);
      if (st.shieldMax > 0) session.shield = Math.max(session.shield, Math.min(st.shieldMax, st.shieldMax * 0.5));
      // 主动道具充能 +1
      for (let i = 0; i < session.activeSlots.length; i++) {
        const s = session.activeSlots[i];
        s.charge = Math.min(s.maxCharge, s.charge + 1);
      }
      spawnRoomEnemies();
      syncPermanentFamiliars();

      const cctx = getCombatCtx();
      Engine.broadcast(session, { kind: 'on_room_enter', position: { x: player.x, y: player.y } }, 1, st.maxDepth, cctx);
      const pityCount = Engine.pityConditionalCombos(session, cctx);
      if (pityCount > 0) {
        addFloat(player.x, player.y - 26, '预兆保底 ×' + pityCount, '#66d9ff', 13);
      }
      emitHud();
    }

    function startRun(maxRooms) {
      const mr = maxRooms || 12;
      session = Engine.createSession(Date.now() & 0xfffffff, { maxRooms: mr });
      now = 0;
      kills = 0;
      totalDmg = 0;
      timeStopTimer = 0;
      invulnTimer = 0;
      blockTimer = 0;
      dashTimer = 0;
      dashCd = 0;
      familiars = [];
      particles = [];
      rings = [];
      beams = [];
      floats = [];
      banners = [];
      enemies = [];
      pBullets = [];
      eBullets = [];
      phase = 'playing';
      paused = false;
      enterRoom();
      pushBanner('第 1 房 · 开战！', '#6ee755');
    }

    function continueNextRoom() {
      if (session.room >= session.maxRooms) {
        phase = 'victory';
        if (cb.onGameOver) {
          cb.onGameOver({ victory: true, room: session.room, maxRooms: session.maxRooms, kills: kills, totalDmg: Math.round(totalDmg), seed: session.seed });
        }
        return;
      }
      session.room += 1;
      phase = 'playing';
      paused = false;
      enterRoom();
      pushBanner('第 ' + session.room + ' 房', '#93c5fd');
    }

    // ==================== 治疗 / 护盾 / 召唤 ====================
    function healPlayer(amount, fromSynergy) {
      const st = Engine.computeStats(session);
      const real = Math.min(amount, st.maxHp - session.hp);
      if (real > 0) {
        session.hp += real;
        addFloat(player.x, player.y - 20, '+' + Math.round(real), '#6ee755', 14);
      }
      if (!fromSynergy && hasSyn('syn_holy_bulwark')) {
        gainShield(2, true);
      }
    }

    function gainShield(amount, fromSynergy) {
      const st = Engine.computeStats(session);
      const cap = Math.max(st.shieldMax, 30);
      session.shield = Math.min(cap, session.shield + amount);
      addFloat(player.x, player.y - 32, '🛡 +' + Math.round(amount), '#66d9ff', 13);
      if (!fromSynergy && hasSyn('syn_holy_bulwark')) {
        healPlayer(st.maxHp * 0.015, true);
      }
    }

    function spawnFamiliar(kind, permanent, dur) {
      const isMicro = kind === 'micro';
      const st = Engine.computeStats(session);
      const cap = isMicro ? DATA.CONSTANTS.MICRO_FAMILIAR_CAP : DATA.CONSTANTS.MAIN_FAMILIAR_CAP;
      let list = familiars.filter(function (f) { return f.isMicro === isMicro; });
      if (list.length >= cap) {
        const oldest = list[0];
        const idx = familiars.indexOf(oldest);
        if (idx !== -1) familiars.splice(idx, 1);
      }
      const f = {
        x: player.x + rand(-34, 34),
        y: player.y + rand(-34, 34),
        r: (isMicro ? 6 : 10) * st.familiarSizeMult,
        isMicro: isMicro,
        permanent: !!permanent,
        life: permanent ? 9999 : (dur || 10) * st.familiarDurMult,
        shootTimer: rand(0.2, 0.7),
        angleOffset: rand(0, Math.PI * 2),
        color: isMicro ? '#86efac' : '#66d9ff'
      };
      familiars.push(f);
      Engine.broadcast(session, { kind: 'on_summon', familiar: f, isMicro: isMicro, position: { x: f.x, y: f.y } }, 1, st.maxDepth, getCombatCtx());
      if (!isMicro && session.sets.set_familiar_swarm === 'active' && Math.random() < 0.99) {
        const micro = {
          x: f.x + 12, y: f.y + 8, r: 6 * st.familiarSizeMult, isMicro: true,
          permanent: false, life: 8 * st.familiarDurMult, shootTimer: 0.4, angleOffset: rand(0, Math.PI * 2), color: '#86efac'
        };
        if (familiars.filter(function (x) { return x.isMicro; }).length < DATA.CONSTANTS.MICRO_FAMILIAR_CAP) {
          familiars.push(micro);
        }
      }
    }

    // ==================== 伤害与状态 ====================
    function applyState(target, stateName, duration) {
      if (!target || target.dead) return;
      target.states[stateName] = Math.max(target.states[stateName] || 0, duration);
    }

    function applyElement(target, elemId, powerMult, depth, maxDepth) {
      if (!target || target.dead || !elemId) return;
      const el = DATA.ELEMENTS[elemId];
      if (!el) return;
      const st = Engine.computeStats(session);
      const durMult = (Engine.hasOverall(session, 'time_dilation') ? 1.5 : 1.0) *
        (elemId === 'fire' && session.sets.set_fire === 'active' ? 2.0 : 1.0) *
        (elemId === 'ice' && session.sets.set_ice === 'active' ? 1.5 : 1.0);
      applyState(target, el.statusName || el.name, (el.duration || 3) * durMult);
      const baseD = st.dmg * (el.baseDmg || 0.1) * (1 + st.elemPowerAdd) * st.elemDmgMult * (powerMult || 1);
      if (baseD > 0) {
        if (el.isDot && Engine.hasOverall(session, 'instant_resolve')) {
          dealDamage(target, baseD * (el.duration || 3) * 0.6, false, el.color, true);
        } else if (!el.isDot) {
          dealDamage(target, baseD, false, el.color, true);
        }
      }
      if (elemId === 'shock') {
        const jumps = 1 + (session.sets.set_shock === 'active' ? 2 : 0) + (Engine.hasOverall(session, 'chain_mod') ? 2 : 0);
        let cur = target;
        const visited = [target];
        for (let j = 0; j < jumps; j++) {
          let next = null;
          let bd = 190;
          for (let k = 0; k < enemies.length; k++) {
            const e = enemies[k];
            if (e.dead || visited.indexOf(e) !== -1) continue;
            const d = dist(cur.x, cur.y, e.x, e.y);
            if (d < bd) { bd = d; next = e; }
          }
          if (!next) break;
          visited.push(next);
          beams.push({ x1: cur.x, y1: cur.y, x2: next.x, y2: next.y, color: '#ffd93d', life: 0.14, maxLife: 0.14, width: 2.5 });
          dealDamage(next, st.dmg * 0.65 * st.elemDmgMult, false, '#ffd93d', true);
          cur = next;
        }
      }
    }

    function dealDamage(target, amount, isCrit, color, isElement) {
      if (!target || target.dead || target.hp === undefined) return 0;
      const st = Engine.computeStats(session);
      let dmg = amount;
      if (!isElement && target.states['破甲'] > 0) dmg *= 1.15;
      if (isElement && target.states['标记'] > 0) dmg *= 1.15;
      if (target.states['易伤'] > 0) dmg *= 1.20;
      if (target.states['冻结'] > 0 && session.sets.set_ice === 'active') dmg *= 1.50;
      if (isCrit) dmg *= st.critDmg;

      target.hp -= dmg;
      target.flash = 0.09;
      totalDmg += dmg;

      // 处决
      if (st.execute > 0 && target.hp > 0 && target.hp <= target.maxHp * st.execute && target.type !== 'boss') {
        target.hp = 0;
        addFloat(target.x, target.y - 24, '处决!', '#ff3864', 14);
      }

      // 吸血
      if (!isElement && st.lifeSteal > 0 && dmg > 0) {
        session.hp = Math.min(st.maxHp, session.hp + dmg * st.lifeSteal);
      }

      addFloat(
        target.x,
        target.y - target.r - 4,
        (isCrit ? '✦' : '') + Math.round(dmg),
        color || (isCrit ? '#ffd93d' : '#f1f5f9'),
        isCrit ? 16 : 12
      );

      if (target.hp <= 0 && !target.dead) {
        target.dead = true;
        kills++;
        burstParticles(target.x, target.y, target.color, target.type === 'boss' ? 22 : 10, target.type === 'boss' ? 260 : 160);
        if (target.type === 'boss') shake = Math.max(shake, 10);
        Engine.broadcast(session, { kind: 'on_kill', enemy: target, position: { x: target.x, y: target.y } }, 2, st.maxDepth, getCombatCtx());
      }
      return dmg;
    }

    function doExplosion(x, y, radius, dmgAmount, color, depth, maxDepth, sourceCombo) {
      const st = Engine.computeStats(session);
      addRing(x, y, radius, color || '#ff7b3b', 0.28);
      burstParticles(x, y, color || '#ffae42', 10, 190);
      shake = Math.max(shake, Math.min(8, radius / 22));
      const chain = Engine.getFullElementChain(session);
      const lastElem = chain.length ? chain[chain.length - 1] : null;
      const cctx = getCombatCtx();
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.dead) continue;
        if (dist(x, y, e.x, e.y) <= radius + e.r) {
          dealDamage(e, dmgAmount, false, color || '#ff9f43', false);
          if (!e.dead && hasSyn('syn_elemental_burst') && lastElem) {
            applyElement(e, lastElem, 0.6, depth + 1, maxDepth);
          }
          if (!e.dead && depth + 1 <= maxDepth && !sourceCombo) {
            Engine.broadcast(session, { kind: 'on_hit', target: e, position: { x: e.x, y: e.y } }, depth + 1, maxDepth, cctx);
          }
        }
      }
    }

    function triggerChainReactionOn(target, depth, maxDepth, scale) {
      const st = Engine.computeStats(session);
      const sc = scale || 1.0;
      const res = Engine.resolveElementChain(session, target, { depth: depth, maxDepth: maxDepth }, function (r, mult, rangeMult, tgt) {
        if (!tgt || tgt.dead) return;
        const dmg = st.dmg * mult * st.elemDmgMult * sc;
        if (r.tag === 'explosive') {
          doExplosion(tgt.x, tgt.y, st.aoeRadius * 1.45 * rangeMult, dmg, '#ff6b35', depth, maxDepth, true);
        } else if (r.tag === 'conduct') {
          addRing(tgt.x, tgt.y, st.aoeRadius * 1.4 * rangeMult, '#66d9ff', 0.24);
          dealDamage(tgt, dmg, false, '#66d9ff', true);
        } else if (dmg > 0) {
          dealDamage(tgt, dmg, false, '#ffb86c', true);
        }
        if (r.applyState) applyState(tgt, r.applyState, 3.0);
        addFloat(tgt.x, tgt.y - tgt.r - 18, r.name, '#c084fc', 12);
        Engine.broadcast(session, { kind: 'on_element_combo', reaction: r, target: tgt, position: { x: tgt.x, y: tgt.y } }, depth + 1, maxDepth, getCombatCtx());
      });
      return res;
    }

    // ==================== 组合效果落地 ====================
    function applyComboEffect(combo, effInst, trigDef, target, ctx, cStats, scale, event) {
      const st = Engine.computeStats(session);
      const id = effInst.effectId;
      const mult = (cStats.dmgMult || 1.0) * (scale || 1.0);
      const tx = target && target.x !== undefined ? target.x : (event && event.position ? event.position.x : player.x);
      const ty = target && target.y !== undefined ? target.y : (event && event.position ? event.position.y : player.y);

      switch (id) {
        case 'E_damage':
          if (target && !target.dead) dealDamage(target, st.dmg * 0.6 * mult, false, '#f87171', false);
          break;
        case 'E_heal':
          healPlayer(st.maxHp * 0.02 * mult, false);
          break;
        case 'E_shield':
          gainShield(5 * mult, false);
          break;
        case 'E_apply_state':
          if (target && !target.dead) {
            const elem = effInst.elementChoice || 'fire';
            applyElement(target, elem, cStats.elemValueMult * mult, ctx.depth, ctx.maxDepth);
            triggerChainReactionOn(target, ctx.depth, ctx.maxDepth, mult);
          }
          break;
        case 'E_spawn':
          spawnFamiliar(effInst.spawnKind || 'main', false, 10);
          break;
        case 'E_explode': {
          const rad = st.aoeRadius * 1.15 * cStats.rangeMult;
          doExplosion(tx, ty, rad, st.dmg * 0.8 * mult, '#ff7b3b', ctx.depth, ctx.maxDepth, false);
          break;
        }
        case 'E_taunt': {
          addRing(tx, ty, 150, '#fbbf24', 0.35);
          for (let i = 0; i < enemies.length; i++) {
            const e = enemies[i];
            if (!e.dead && dist(tx, ty, e.x, e.y) <= 150) {
              e.stunTimer = Math.max(e.stunTimer, 1.2);
            }
          }
          if (hasSyn('syn_taunt_bomb')) {
            doExplosion(tx, ty, 110, st.dmg * 0.8 * mult, '#f59e0b', ctx.depth, ctx.maxDepth, true);
          }
          break;
        }
        case 'E_block':
          blockTimer = 5.0;
          addFloat(player.x, player.y - 26, '格挡就绪', '#93c5fd', 12);
          break;
        case 'E_trigger':
          if (effInst.targetComboId) {
            const tc = Engine.findCombo(session, effInst.targetComboId);
            if (tc && tc.id !== combo.id && tc.enabled && !ctx.triggered[tc.id]) {
              const te = Engine.findEffectInst(session, tc.effectInstanceId);
              const tt = Engine.findTriggerInst(session, tc.triggerInstanceId);
              if (te && tt) {
                ctx.triggered[tc.id] = true;
                applyComboEffect(tc, te, DATA.TRIGGERS[tt.triggerId], target, ctx, Engine.getComboStats(session, tc), 1.0, event);
              }
            }
          }
          break;
        default:
          break;
      }
    }

    // ==================== 玩家受伤与闪避 ====================
    function hurtPlayer(rawDmg, attacker) {
      if (invulnTimer > 0 || dashTimer > 0) return;
      const st = Engine.computeStats(session);
      if (Math.random() < st.dodge) {
        addFloat(player.x, player.y - 22, '闪避!', '#6ee755', 14);
        Engine.broadcast(session, { kind: 'on_dodge', attacker: attacker, position: { x: player.x, y: player.y } }, 1, st.maxDepth, getCombatCtx());
        return;
      }
      if (blockTimer > 0) {
        blockTimer = 0;
        addFloat(player.x, player.y - 22, '格挡!', '#66d9ff', 14);
        addRing(player.x, player.y, 44, '#66d9ff', 0.25);
        if (hasSyn('syn_ironwall')) gainShield(10, false);
        return;
      }
      const dmg = Math.max(1, rawDmg * (1 - st.dr));
      let rem = dmg;
      if (session.shield > 0) {
        const absorb = Math.min(session.shield, rem);
        session.shield -= absorb;
        rem -= absorb;
      }
      session.hp = Math.max(0, session.hp - rem);
      player.flash = 0.2;
      invulnTimer = 0.45;
      shake = Math.max(shake, 6);
      addFloat(player.x, player.y - 20, '-' + Math.round(dmg), '#ff4d6d', 15);
      Engine.broadcast(session, { kind: 'on_hurt', attacker: attacker, damage: dmg, position: { x: player.x, y: player.y } }, 1, st.maxDepth, getCombatCtx());

      if (hasRes('res_thorns')) {
        addRing(player.x, player.y, 120, '#f43f5e', 0.25);
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (!e.dead && dist(player.x, player.y, e.x, e.y) <= 120) {
            dealDamage(e, st.dmg * 1.5 * st.thornsDmgMult, false, '#f43f5e', false);
          }
        }
      }

      if (session.hp <= 0) {
        phase = 'gameover';
        if (cb.onGameOver) {
          cb.onGameOver({ victory: false, room: session.room, maxRooms: session.maxRooms, kills: kills, totalDmg: Math.round(totalDmg), seed: session.seed });
        }
      }
    }

    // ==================== 玩家攻击 ====================
    function spawnBullet(x, y, ang, opts) {
      const st = Engine.computeStats(session);
      const o = opts || {};
      let pierce = (o.pierce || 0) + (hasEff('E_pierce') ? 1 : 0);
      let bounce = (o.bounce || 0) + (hasEff('E_bounce') ? 1 : 0);
      const ret = o.ret !== undefined ? o.ret : hasEff('E_return');
      let dmg = o.dmg !== undefined ? o.dmg : st.dmg;
      if (hasSyn('syn_split_pierce')) pierce += 1;
      if (hasSyn('syn_pierce_return')) { pierce += 2; dmg *= 1.2; }
      if (hasSyn('syn_boomerang') && ret) { bounce += 1; dmg *= 1.15; }
      pBullets.push({
        x: x, y: y,
        vx: Math.cos(ang) * (o.speed || st.projSpeed),
        vy: Math.sin(ang) * (o.speed || st.projSpeed),
        r: o.r || (o.fromFamiliar ? 4.5 : 5.5),
        dmg: dmg,
        pierce: pierce,
        bounce: bounce,
        ret: !!ret,
        returning: false,
        homing: !!o.homing,
        fromFamiliar: !!o.fromFamiliar,
        isSplit: !!o.isSplit,
        life: o.life || (st.range / (o.speed || st.projSpeed)),
        maxLife: o.life || (st.range / (o.speed || st.projSpeed)),
        hitIds: {},
        color: o.color || (o.fromFamiliar ? '#66d9ff' : '#38bdf8')
      });
    }

    function firePlayerWeapon() {
      const st = Engine.computeStats(session);
      const baseAng = angleTo(player.x, player.y, mouse.x, mouse.y);
      const form = session.currentForm;
      const count = st.projCount;

      if (form === 'form_beam' || form === 'form_laser') {
        const len = Math.max(st.range, 560);
        const x2 = player.x + Math.cos(baseAng) * len;
        const y2 = player.y + Math.sin(baseAng) * len;
        beams.push({ x1: player.x, y1: player.y, x2: x2, y2: y2, color: form === 'form_laser' ? '#ff3864' : '#38bdf8', life: 0.16, maxLife: 0.16, width: form === 'form_beam' ? 9 : 6 });
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (e.dead) continue;
          const t = clamp(((e.x - player.x) * Math.cos(baseAng) + (e.y - player.y) * Math.sin(baseAng)) / len, 0, 1);
          const px = player.x + Math.cos(baseAng) * len * t;
          const py = player.y + Math.sin(baseAng) * len * t;
          if (dist(e.x, e.y, px, py) <= e.r + 12) {
            onPlayerHitEnemy(e, null, st.dmg * (form === 'form_laser' ? 1.35 : 1.0));
          }
        }
        return;
      }

      if (form === 'form_chain_lightning') {
        let cur = { x: player.x, y: player.y };
        const visited = [];
        for (let j = 0; j < 4; j++) {
          let next = null, bd = 260;
          for (let i = 0; i < enemies.length; i++) {
            const e = enemies[i];
            if (e.dead || visited.indexOf(e) !== -1) continue;
            const d = dist(cur.x, cur.y, e.x, e.y);
            if (d < bd) { bd = d; next = e; }
          }
          if (!next) break;
          visited.push(next);
          beams.push({ x1: cur.x, y1: cur.y, x2: next.x, y2: next.y, color: '#ffd93d', life: 0.15, maxLife: 0.15, width: 3 });
          onPlayerHitEnemy(next, null, st.dmg * (1 - j * 0.1));
          cur = next;
        }
        return;
      }

      if (form === 'form_shotgun') {
        const pellets = 4 + count;
        for (let i = 0; i < pellets; i++) {
          const a = baseAng + (i - (pellets - 1) / 2) * 0.13;
          spawnBullet(player.x, player.y, a, { dmg: st.dmg * 0.72, speed: st.projSpeed * 0.95, color: '#fb923c' });
        }
        return;
      }

      if (form === 'form_boomerang') {
        for (let i = 0; i < count; i++) {
          const a = baseAng + (i - (count - 1) / 2) * 0.18;
          spawnBullet(player.x, player.y, a, { dmg: st.dmg * 1.1, ret: true, color: '#a3e635', r: 7 });
        }
        return;
      }

      if (form === 'form_missile') {
        for (let i = 0; i < count; i++) {
          const a = baseAng + (i - (count - 1) / 2) * 0.25;
          spawnBullet(player.x, player.y, a, { dmg: st.dmg * 1.05, speed: st.projSpeed * 0.78, homing: true, color: '#f472b6', r: 6.5 });
        }
        return;
      }

      if (form === 'form_summon_attack') {
        if (familiars.length < 4) spawnFamiliar('micro', false, 6);
        for (let i = 0; i < count; i++) {
          const a = baseAng + (i - (count - 1) / 2) * 0.14;
          spawnBullet(player.x, player.y, a, { dmg: st.dmg * 0.85, color: '#86efac' });
        }
        return;
      }

      // 默认投射物 / form_orbital 附带基础射击
      const spread = count === 1 ? 0 : 0.14;
      for (let i = 0; i < count; i++) {
        const a = baseAng + (i - (count - 1) / 2) * spread;
        spawnBullet(player.x, player.y, a);
      }
    }

    function onPlayerHitEnemy(target, bullet, baseDmg) {
      if (!target || target.dead) return;
      const st = Engine.computeStats(session);
      const isCrit = Math.random() < st.critChance;
      dealDamage(target, baseDmg, isCrit, null, false);

      // 附魔附加元素（每击一次）
      const chain = Engine.getFullElementChain(session);
      for (let i = 0; i < session.elementChain.length; i++) {
        applyElement(target, session.elementChain[i], 1.0, 1, st.maxDepth);
      }
      if (chain.length >= 2) {
        triggerChainReactionOn(target, 1, st.maxDepth, 1.0);
      }

      // 双生共鸣：弹幕炼金
      if (hasRes('res_barrage') && chain.length >= 1) {
        applyElement(target, chain[chain.length - 1], 0.8, 1, st.maxDepth);
      }
      // 协同：集束炸弹
      if (bullet && !bullet.isSplit && hasSyn('syn_cluster')) {
        doExplosion(target.x, target.y, 55, st.dmg * 0.35, '#ff9f43', 2, st.maxDepth, true);
      }
      // 协同：自爆跟班
      if (bullet && bullet.fromFamiliar && hasSyn('syn_bomb_familiar')) {
        doExplosion(target.x, target.y, 55, st.dmg * 0.5, '#66d9ff', 2, st.maxDepth, true);
      }
      // 分裂（仅主投射物触发一次）
      if (bullet && !bullet.isSplit && hasEff('E_split')) {
        const splitDmg = hasSyn('syn_split_pierce') ? bullet.dmg : bullet.dmg * 0.85;
        for (let k = -1; k <= 1; k += 2) {
          const a = Math.atan2(bullet.vy, bullet.vx) + k * 0.55;
          spawnBullet(bullet.x, bullet.y, a, { dmg: splitDmg, isSplit: true, life: 0.45, r: 4, color: '#fbbf24' });
        }
      }

      // 同一上下文广播 on_hit，暴击紧接着广播 on_crit
      const cctx = getCombatCtx();
      const sharedCtx = { eventId: session.nextSeq++, depth: 1, maxDepth: st.maxDepth, triggered: {} };
      const ev = { kind: 'on_hit', target: target, position: { x: target.x, y: target.y }, projectile: bullet, isCrit: isCrit };
      Engine.broadcast(session, ev, 1, st.maxDepth, cctx, sharedCtx);
      if (isCrit) {
        Engine.broadcast(session, { kind: 'on_crit', target: target, position: { x: target.x, y: target.y }, projectile: bullet, isCrit: true }, 1, st.maxDepth, cctx, sharedCtx);
        if (hasRes('res_crit')) {
          for (let s = -1; s <= 1; s += 2) {
            spawnBullet(player.x, player.y, angleTo(player.x, player.y, target.x, target.y) + s * 0.4, {
              dmg: st.dmg * 0.6, homing: true, isSplit: true, color: '#ffd93d', r: 4.5
            });
          }
        }
        if (hasRes('res_crit_element') && chain.length >= 3) {
          triggerChainReactionOn(target, 2, st.maxDepth, 0.7);
        }
      }
    }

    // ==================== 主动道具 ====================
    function useActiveSlot(idx) {
      if (phase !== 'playing' && phase !== 'reward') return null;
      const slot = session.activeSlots[idx];
      if (!slot || slot.charge < slot.maxCharge) return null;
      const st = Engine.computeStats(session);
      if (slot.id === 'active_reroll') {
        if (phase !== 'reward') {
          pushBanner('重抽仅在奖励界面可用', '#94a3b8');
          return null;
        }
        slot.charge = 0;
        Engine.broadcast(session, { kind: 'on_active_use', active: slot.id, position: { x: player.x, y: player.y } }, 1, st.maxDepth, getCombatCtx());
        return 'reroll';
      }
      if (phase !== 'playing') return null;
      slot.charge = 0;
      const item = DATA.OVERALL_ITEMS[slot.id];
      pushBanner('主动：' + (item ? item.name : slot.id), '#38bdf8');
      switch (slot.id) {
        case 'active_nuke':
          shake = 12;
          addRing(player.x, player.y, 460, '#ff6b35', 0.45);
          for (let i = 0; i < enemies.length; i++) {
            const e = enemies[i];
            if (!e.dead) {
              dealDamage(e, st.dmg * 4.2, false, '#ff6b35', true);
              if (!e.dead) triggerChainReactionOn(e, 1, st.maxDepth, 1.0);
            }
          }
          break;
        case 'active_heal':
          healPlayer(st.maxHp * 0.5, false);
          break;
        case 'active_shield':
          invulnTimer = Math.max(invulnTimer, 4.0);
          gainShield(40, false);
          break;
        case 'active_summon_swarm':
          for (let i = 0; i < 5; i++) spawnFamiliar('main', false, 10);
          break;
        case 'active_element_burst':
          for (let i = 0; i < enemies.length; i++) {
            if (!enemies[i].dead) triggerChainReactionOn(enemies[i], 1, st.maxDepth, 1.2);
          }
          break;
        case 'active_time_stop':
          timeStopTimer = 3.0;
          addRing(player.x, player.y, 500, '#c084fc', 0.4);
          break;
        default:
          break;
      }
      Engine.broadcast(session, { kind: 'on_active_use', active: slot.id, position: { x: player.x, y: player.y } }, 1, st.maxDepth, getCombatCtx());
      if (hasRes('res_guardian')) {
        for (let i = 0; i < enemies.length; i++) {
          if (!enemies[i].dead) triggerChainReactionOn(enemies[i], 2, st.maxDepth, 0.7);
        }
      }
      emitHud();
      return slot.id;
    }

    // ==================== 主循环更新 ====================
    function update(dt) {
      if (phase !== 'playing' || paused) return;
      now += dt;
      shake = Math.max(0, shake - dt * 28);
      if (invulnTimer > 0) invulnTimer -= dt;
      if (blockTimer > 0) blockTimer -= dt;
      if (dashCd > 0) dashCd -= dt;
      if (timeStopTimer > 0) timeStopTimer -= dt;
      if (player.flash > 0) player.flash -= dt;

      const st = Engine.computeStats(session);
      if (st.regen > 0 && session.hp < st.maxHp) {
        session.hp = Math.min(st.maxHp, session.hp + st.regen * dt);
      }

      // 延迟回响
      Engine.tickEchoes(session, now, getCombatCtx());

      // 玩家移动 & 冲刺
      let mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
      let my = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
      if (mx !== 0 || my !== 0) {
        const l = Math.hypot(mx, my);
        mx /= l; my /= l;
      }
      if ((keys.Space || keys.ShiftLeft || keys.ShiftRight) && dashCd <= 0 && dashTimer <= 0) {
        dashTimer = 0.2;
        dashCd = 0.95;
        dashDx = mx || Math.cos(angleTo(player.x, player.y, mouse.x, mouse.y));
        dashDy = my || Math.sin(angleTo(player.x, player.y, mouse.x, mouse.y));
        burstParticles(player.x, player.y, '#66d9ff', 6, 120);
      }
      if (dashTimer > 0) {
        dashTimer -= dt;
        player.x += dashDx * st.speed * 2.7 * dt;
        player.y += dashDy * st.speed * 2.7 * dt;
        player.afterimages.push({ x: player.x, y: player.y, life: 0.16 });
      } else {
        player.x += mx * st.speed * dt;
        player.y += my * st.speed * dt;
      }
      player.x = clamp(player.x, PAD + player.r, W - PAD - player.r);
      player.y = clamp(player.y, PAD + player.r, H - PAD - player.r);

      // 自动开火
      fireTimer -= dt;
      if (fireTimer <= 0) {
        firePlayerWeapon();
        fireTimer = 1 / Math.max(0.5, st.fireRate);
      }

      // 环绕刀片形态
      if (session.currentForm === 'form_orbital') {
        orbitAngle += dt * 4.2;
        orbitTick -= dt;
        if (orbitTick <= 0) {
          orbitTick = 0.22;
          for (let b = 0; b < 3; b++) {
            const ox = player.x + Math.cos(orbitAngle + b * (Math.PI * 2 / 3)) * 56;
            const oy = player.y + Math.sin(orbitAngle + b * (Math.PI * 2 / 3)) * 56;
            for (let i = 0; i < enemies.length; i++) {
              const e = enemies[i];
              if (!e.dead && dist(ox, oy, e.x, e.y) <= e.r + 14) {
                onPlayerHitEnemy(e, null, st.dmg * 0.7);
              }
            }
          }
        }
      }

      // 跟班
      for (let i = familiars.length - 1; i >= 0; i--) {
        const f = familiars[i];
        if (!f.permanent) {
          f.life -= dt;
          if (f.life <= 0) {
            familiars.splice(i, 1);
            if (!f.isMicro) {
              Engine.broadcast(session, { kind: 'on_familiar_death', familiar: f, position: { x: f.x, y: f.y } }, 1, st.maxDepth, getCombatCtx());
            }
            continue;
          }
        }
        f.angleOffset += dt * (f.isMicro ? 2.4 : 1.5) * st.familiarMoveMult;
        const rad = f.isMicro ? 42 : 66;
        const tx = player.x + Math.cos(f.angleOffset) * rad;
        const ty = player.y + Math.sin(f.angleOffset) * rad;
        f.x += (tx - f.x) * Math.min(1, dt * 6);
        f.y += (ty - f.y) * Math.min(1, dt * 6);
        f.shootTimer -= dt;
        if (f.shootTimer <= 0) {
          const tgt = findNearestEnemy(f.x, f.y);
          if (tgt) {
            const shots = (!f.isMicro && hasRes('res_familiar')) ? 2 : 1;
            const fDmg = st.dmg * st.familiarInherit * st.familiarDmgMult * (f.isMicro ? 0.45 : 0.75);
            for (let s = 0; s < shots; s++) {
              const a = angleTo(f.x, f.y, tgt.x, tgt.y) + (s - (shots - 1) / 2) * 0.14;
              spawnBullet(f.x, f.y, a, { dmg: fDmg, speed: 460, fromFamiliar: true, isSplit: true, color: f.color, r: f.isMicro ? 3.5 : 4.5 });
            }
            f.shootTimer = (f.isMicro ? 1.1 : 0.85) / st.familiarRateMult;
          } else {
            f.shootTimer = 0.25;
          }
        }
      }

      // 玩家投射物
      for (let i = pBullets.length - 1; i >= 0; i--) {
        const b = pBullets[i];
        b.life -= dt;
        if (b.homing) {
          const tgt = findNearestEnemy(b.x, b.y);
          if (tgt) {
            const sp = Math.hypot(b.vx, b.vy);
            const cur = Math.atan2(b.vy, b.vx);
            const desired = angleTo(b.x, b.y, tgt.x, tgt.y);
            let diff = desired - cur;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            const na = cur + clamp(diff, -dt * 5.2, dt * 5.2);
            b.vx = Math.cos(na) * sp;
            b.vy = Math.sin(na) * sp;
          }
        }
        if (b.ret && !b.returning && b.life < b.maxLife * 0.5) {
          b.returning = true;
          b.hitIds = {};
        }
        if (b.returning) {
          const sp = Math.hypot(b.vx, b.vy);
          const a = angleTo(b.x, b.y, player.x, player.y);
          b.vx = Math.cos(a) * sp;
          b.vy = Math.sin(a) * sp;
          if (dist(b.x, b.y, player.x, player.y) < 18) { pBullets.splice(i, 1); continue; }
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        // 墙壁碰撞 / 弹跳
        let bounced = false;
        if (b.x < PAD || b.x > W - PAD) {
          if (b.bounce > 0) { b.vx *= -1; b.x = clamp(b.x, PAD, W - PAD); b.bounce--; bounced = true; }
          else { pBullets.splice(i, 1); continue; }
        }
        if (b.y < PAD || b.y > H - PAD) {
          if (b.bounce > 0) { b.vy *= -1; b.y = clamp(b.y, PAD, H - PAD); b.bounce--; bounced = true; }
          else { pBullets.splice(i, 1); continue; }
        }
        if (bounced && hasSyn('syn_bounce_bomb')) {
          doExplosion(b.x, b.y, 50, st.dmg * 0.4, '#ffd93d', 2, st.maxDepth, true);
        }

        // 敌人命中
        let removed = false;
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          if (e.dead || b.hitIds[e.id]) continue;
          if (dist(b.x, b.y, e.x, e.y) <= b.r + e.r) {
            b.hitIds[e.id] = true;
            if (b.fromFamiliar) {
              dealDamage(e, b.dmg, Math.random() < (st.critChance * st.familiarInherit + st.familiarCritAdd), '#66d9ff', false);
              if (hasSyn('syn_bomb_familiar')) {
                doExplosion(e.x, e.y, 55, st.dmg * 0.5, '#66d9ff', 2, st.maxDepth, true);
              }
            } else {
              onPlayerHitEnemy(e, b, b.dmg);
            }
            if (b.pierce > 0) {
              b.pierce--;
            } else if (b.bounce > 0) {
              b.bounce--;
              const next = findNearestEnemy(b.x, b.y, e);
              if (next) {
                const sp = Math.hypot(b.vx, b.vy);
                const a = angleTo(b.x, b.y, next.x, next.y);
                b.vx = Math.cos(a) * sp;
                b.vy = Math.sin(a) * sp;
              }
              if (hasSyn('syn_bounce_bomb')) {
                doExplosion(b.x, b.y, 50, st.dmg * 0.4, '#ffd93d', 2, st.maxDepth, true);
              }
            } else if (!b.ret) {
              removed = true;
              break;
            }
          }
        }
        if (removed || b.life <= 0) pBullets.splice(i, 1);
      }

      // 敌人更新 & 状态跳伤
      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        if (e.dead) { enemies.splice(i, 1); continue; }
        if (e.flash > 0) e.flash -= dt;

        // 状态递减
        const sKeys = Object.keys(e.states);
        for (let k = 0; k < sKeys.length; k++) {
          e.states[sKeys[k]] -= dt;
          if (e.states[sKeys[k]] <= 0) delete e.states[sKeys[k]];
        }
        // DoT 跳伤
        e.dotTimer += dt * st.tickRateMult;
        if (e.dotTimer >= 0.5) {
          e.dotTimer = 0;
          if (e.states['燃烧'] > 0) dealDamage(e, st.dmg * 0.08 * st.dotDmgMult, false, '#ff6b35', true);
          if (e.states['毒素'] > 0 && !e.dead) dealDamage(e, st.dmg * 0.06 * st.dotDmgMult, false, '#6ee755', true);
          if (e.states['流血'] > 0 && !e.dead) dealDamage(e, st.dmg * 0.05 * st.dotDmgMult, false, '#e63946', true);
          if (e.dead) { enemies.splice(i, 1); continue; }
        }

        if (timeStopTimer > 0 || e.states['冻结'] > 0) continue;
        if (e.stunTimer > 0) { e.stunTimer -= dt; continue; }

        const slowMult = e.states['减速'] > 0 ? 0.72 : 1.0;
        const a = angleTo(e.x, e.y, player.x, player.y);
        const d = dist(e.x, e.y, player.x, player.y);
        if (e.type === 'shooter') {
          if (d > 210) { e.x += Math.cos(a) * e.spd * slowMult * dt; e.y += Math.sin(a) * e.spd * slowMult * dt; }
          e.shootTimer -= dt;
          if (e.shootTimer <= 0) {
            e.shootTimer = 2.0;
            eBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 210, vy: Math.sin(a) * 210, r: 5, dmg: e.dmg, color: '#c084fc', life: 3.5 });
          }
        } else if (e.type === 'boss') {
          e.x += Math.cos(a) * e.spd * slowMult * dt;
          e.y += Math.sin(a) * e.spd * slowMult * dt;
          e.shootTimer -= dt;
          if (e.shootTimer <= 0) {
            e.shootTimer = 1.55;
            const n = 10;
            for (let s = 0; s < n; s++) {
              const ba = a + (s / n) * Math.PI * 2;
              eBullets.push({ x: e.x, y: e.y, vx: Math.cos(ba) * 195, vy: Math.sin(ba) * 195, r: 6, dmg: e.dmg * 0.85, color: '#ff3864', life: 4.0 });
            }
          }
        } else {
          e.x += Math.cos(a) * e.spd * slowMult * dt;
          e.y += Math.sin(a) * e.spd * slowMult * dt;
        }
        e.x = clamp(e.x, PAD + e.r, W - PAD - e.r);
        e.y = clamp(e.y, PAD + e.r, H - PAD - e.r);

        if (dist(e.x, e.y, player.x, player.y) < e.r + player.r) {
          hurtPlayer(e.dmg * (e.states['虚弱'] > 0 ? 0.85 : 1.0), e);
        }
      }

      // 敌人子弹
      for (let i = eBullets.length - 1; i >= 0; i--) {
        const b = eBullets[i];
        if (timeStopTimer <= 0) {
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.life -= dt;
        }
        if (b.x < PAD || b.x > W - PAD || b.y < PAD || b.y > H - PAD || b.life <= 0) {
          eBullets.splice(i, 1); continue;
        }
        if (dist(b.x, b.y, player.x, player.y) < b.r + player.r) {
          hurtPlayer(b.dmg, null);
          eBullets.splice(i, 1);
        }
      }

      // 特效衰减
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= 0.94; p.vy *= 0.94;
        p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
      }
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.life -= dt;
        r.r = r.maxR * (1 - r.life / r.maxLife);
        if (r.life <= 0) rings.splice(i, 1);
      }
      for (let i = beams.length - 1; i >= 0; i--) {
        beams[i].life -= dt;
        if (beams[i].life <= 0) beams.splice(i, 1);
      }
      for (let i = floats.length - 1; i >= 0; i--) {
        const f = floats[i];
        f.y += f.vy * dt;
        f.life -= dt;
        if (f.life <= 0) floats.splice(i, 1);
      }
      for (let i = player.afterimages.length - 1; i >= 0; i--) {
        player.afterimages[i].life -= dt;
        if (player.afterimages[i].life <= 0) player.afterimages.splice(i, 1);
      }
      for (let i = banners.length - 1; i >= 0; i--) {
        banners[i].life -= dt;
        if (banners[i].life <= 0) banners.splice(i, 1);
      }

      // 清房检查
      if (enemies.length === 0 && phase === 'playing') {
        if (session.room >= session.maxRooms) {
          phase = 'victory';
          if (cb.onGameOver) {
            cb.onGameOver({ victory: true, room: session.room, maxRooms: session.maxRooms, kills: kills, totalDmg: Math.round(totalDmg), seed: session.seed });
          }
        } else {
          phase = 'reward';
          if (cb.onRoomClear) cb.onRoomClear();
        }
      }

      hudTimer += dt;
      if (hudTimer >= 0.1) {
        hudTimer = 0;
        emitHud();
      }
    }

    function emitHud() {
      if (!cb.onHud) return;
      const st = Engine.computeStats(session);
      const chain = Engine.getFullElementChain(session);
      const finalInfo = Engine.evaluateChainFinal(chain, Engine.hasOverall(session, 'chain_reverse'));
      cb.onHud({
        phase: phase,
        room: session.room,
        maxRooms: session.maxRooms,
        enemiesLeft: enemies.length,
        hp: session.hp,
        maxHp: st.maxHp,
        shield: session.shield,
        shieldMax: st.shieldMax,
        stats: st,
        activeSlots: session.activeSlots,
        chain: chain,
        finalInfo: finalInfo,
        synergies: session.synergies,
        resonances: session.resonances,
        now: now
      });
    }

    // ==================== 渲染 ====================
    function render() {
      ctx.save();
      if (shake > 0.2) {
        ctx.translate(rand(-shake, shake), rand(-shake, shake));
      }
      // 背景
      ctx.fillStyle = '#0e131b';
      ctx.fillRect(0, 0, W, H);
      // 细网格
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
      ctx.lineWidth = 1;
      for (let x = PAD; x <= W - PAD; x += 48) {
        ctx.beginPath(); ctx.moveTo(x, PAD); ctx.lineTo(x, H - PAD); ctx.stroke();
      }
      for (let y = PAD; y <= H - PAD; y += 48) {
        ctx.beginPath(); ctx.moveTo(PAD, y); ctx.lineTo(W - PAD, y); ctx.stroke();
      }
      // 场地边框
      ctx.strokeStyle = timeStopTimer > 0 ? '#c084fc' : 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 3;
      ctx.strokeRect(PAD, PAD, W - PAD * 2, H - PAD * 2);

      // 冲击环
      for (let i = 0; i < rings.length; i++) {
        const r = rings[i];
        ctx.globalAlpha = Math.max(0, r.life / r.maxLife);
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // 光束 / 闪电
      for (let i = 0; i < beams.length; i++) {
        const bm = beams[i];
        ctx.globalAlpha = Math.max(0, bm.life / bm.maxLife);
        ctx.strokeStyle = bm.color;
        ctx.lineWidth = bm.width;
        ctx.beginPath(); ctx.moveTo(bm.x1, bm.y1); ctx.lineTo(bm.x2, bm.y2); ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // 残影
      for (let i = 0; i < player.afterimages.length; i++) {
        const a = player.afterimages[i];
        ctx.fillStyle = 'rgba(102, 217, 255, ' + (a.life * 2.2) + ')';
        ctx.beginPath(); ctx.arc(a.x, a.y, player.r - 2, 0, Math.PI * 2); ctx.fill();
      }

      // 环绕刀片
      if (session.currentForm === 'form_orbital') {
        for (let b = 0; b < 3; b++) {
          const ox = player.x + Math.cos(orbitAngle + b * (Math.PI * 2 / 3)) * 56;
          const oy = player.y + Math.sin(orbitAngle + b * (Math.PI * 2 / 3)) * 56;
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath(); ctx.arc(ox, oy, 8, 0, Math.PI * 2); ctx.fill();
        }
      }

      // 跟班
      for (let i = 0; i < familiars.length; i++) {
        const f = familiars[i];
        ctx.fillStyle = f.color;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // 敌人
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        ctx.fillStyle = e.flash > 0 ? '#ffffff' : (e.states['冻结'] > 0 ? '#66d9ff' : e.color);
        if (e.type === 'shooter') {
          ctx.beginPath();
          ctx.moveTo(e.x, e.y - e.r); ctx.lineTo(e.x + e.r, e.y);
          ctx.lineTo(e.x, e.y + e.r); ctx.lineTo(e.x - e.r, e.y);
          ctx.closePath(); ctx.fill();
        } else if (e.type === 'tank') {
          ctx.fillRect(e.x - e.r, e.y - e.r, e.r * 2, e.r * 2);
        } else {
          ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fill();
        }
        // 血条
        const bw = e.type === 'boss' ? 84 : e.r * 2.1;
        const bh = e.type === 'boss' ? 7 : 4;
        const bx = e.x - bw / 2;
        const by = e.y - e.r - 11;
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = e.type === 'boss' ? '#ff3864' : '#ef4444';
        ctx.fillRect(bx, by, bw * clamp(e.hp / e.maxHp, 0, 1), bh);
        if (e.stunTimer > 0) {
          ctx.fillStyle = '#fde047';
          ctx.font = 'bold 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('★', e.x, e.y - e.r - 15);
        }
      }

      // 玩家
      const aimAng = angleTo(player.x, player.y, mouse.x, mouse.y);
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(aimAng);
      ctx.fillStyle = player.flash > 0 ? '#ffffff' : '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(player.r + 6, 0);
      ctx.lineTo(-player.r, -player.r * 0.85);
      ctx.lineTo(-player.r * 0.6, 0);
      ctx.lineTo(-player.r, player.r * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      if (blockTimer > 0) {
        ctx.strokeStyle = 'rgba(102, 217, 255, 0.85)';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(player.x, player.y, player.r + 10, 0, Math.PI * 2); ctx.stroke();
      } else if (session.shield > 0) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(player.x, player.y, player.r + 7, 0, Math.PI * 2); ctx.stroke();
      }

      // 子弹
      for (let i = 0; i < pBullets.length; i++) {
        const b = pBullets[i];
        ctx.fillStyle = b.color;
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
      }
      for (let i = 0; i < eBullets.length; i++) {
        const b = eBullets[i];
        ctx.fillStyle = b.color;
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
      }

      // 粒子
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 飘字
      ctx.textAlign = 'center';
      for (let i = 0; i < floats.length; i++) {
        const f = floats[i];
        ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
        ctx.font = 'bold ' + f.size + 'px sans-serif';
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y);
      }
      ctx.globalAlpha = 1;

      // 顶部横幅
      for (let i = 0; i < banners.length; i++) {
        const bn = banners[i];
        ctx.globalAlpha = Math.min(1, bn.life / 0.6);
        ctx.font = 'bold 16px sans-serif';
        ctx.fillStyle = bn.color;
        ctx.textAlign = 'center';
        ctx.fillText(bn.text, W / 2, 62 + i * 22);
      }
      ctx.globalAlpha = 1;

      ctx.restore();
    }

    function loop(ts) {
      if (destroyed) return;
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      update(dt);
      render();
      rafId = requestAnimationFrame(loop);
    }

    // ==================== 事件监听 ====================
    function onKeyDown(e) {
      keys[e.code] = true;
      if (e.code === 'Space' && phase === 'playing') e.preventDefault();
      if (phase === 'playing') {
        if (e.code === 'KeyQ') useActiveSlot(0);
        if (e.code === 'KeyE') useActiveSlot(1);
        if (e.code === 'KeyR') useActiveSlot(2);
      }
    }
    function onKeyUp(e) {
      keys[e.code] = false;
    }
    function onMouseMove(e) {
      const rect = canvas.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * W;
      mouse.y = ((e.clientY - rect.top) / rect.height) * H;
    }
    function onMouseDown() { mouse.down = true; }
    function onMouseUp() { mouse.down = false; }

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);

    rafId = requestAnimationFrame(loop);

    return {
      startRun: startRun,
      continueNextRoom: continueNextRoom,
      useActiveSlot: useActiveSlot,
      setPaused: function (v) { paused = !!v; },
      pushBanner: pushBanner,
      getSession: function () { return session; },
      getState: function () {
        return {
          phase: phase,
          room: session.room,
          maxRooms: session.maxRooms,
          enemiesLeft: enemies.length,
          hp: session.hp,
          maxHp: Engine.computeStats(session).maxHp,
          shield: session.shield,
          paused: paused
        };
      },
      destroy: function () {
        destroyed = true;
        cancelAnimationFrame(rafId);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        canvas.removeEventListener('mousemove', onMouseMove);
        canvas.removeEventListener('mousedown', onMouseDown);
        window.removeEventListener('mouseup', onMouseUp);
      }
    };
  }

  RG.Game = { create: createGame };
})(typeof window !== 'undefined' ? window : globalThis);
