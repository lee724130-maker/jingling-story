/* 存储抽象层：local JSON 文件 / MySQL 两种实现，接口一致 */
import * as fs from 'fs';
import * as path from 'path';
import { config } from './config';
import { SaveData } from '../../../shared/types';
import { SKILLS, GROWTH_CONFIG, isAbilityId } from '../../../shared/gamedata';
import { dateKey } from '../../../shared/dailies';
import { ARENA_DAILY_LIMIT, seasonWeekKey } from '../../../shared/arena';
import { EGGS, MAX_EGGS, isEggId } from '../../../shared/eggs';

/** 存档读取时补齐精灵派生字段（老存档兼容），不写库，仅保证内存对象结构完整。
 *  方向C 新增：羁绊度 bond、个体特性覆盖 abilityOverride。 */
function ensureSaveShape(data: SaveData): SaveData {
  const flags = data.progress?.flags;
  const rebalance = Array.isArray(flags) && !flags.includes('balance:pp_v2');
  for (const m of [...(data.team || []), ...(data.storage || [])]) {
    if (rebalance || !Array.isArray(m.pp) || m.pp.length !== m.skills.length) {
      m.pp = m.skills.map(s => SKILLS[s]?.pp || 20);
    }
    // 异常状态字段补齐（旧存档缺省视为无状态）
    if (m.status === undefined) m.status = null;
    if (typeof m.statusTurns !== 'number') m.statusTurns = 0;
    // 羁绊度：旧档/非法值归零，超上限裁剪
    const bond = Number(m.bond);
    m.bond = Number.isFinite(bond)
      ? Math.max(0, Math.min(GROWTH_CONFIG.bondMax, Math.floor(bond)))
      : 0;
    // 特性覆盖：旧档补齐为 null，非法 id 也回退到物种固定特性
    m.abilityOverride = isAbilityId(m.abilityOverride) ? m.abilityOverride : null;
  }
  if (rebalance && flags) flags.push('balance:pp_v2');

  // 每日任务：旧档补齐；跨天清零 counters/claimed 并刷新 date
  const today = dateKey();
  if (!data.daily || typeof data.daily !== 'object') {
    data.daily = { date: today, counters: {}, claimed: [] };
  } else {
    if (!data.daily.counters || typeof data.daily.counters !== 'object') data.daily.counters = {};
    if (!Array.isArray(data.daily.claimed)) data.daily.claimed = [];
    if (data.daily.date !== today) {
      data.daily.counters = {};
      data.daily.claimed = [];
      data.daily.date = today;
    }
  }

  // 竞技场：旧档补齐；挑战次数按天重置（积分/战绩保留）
  if (!data.arena || typeof data.arena !== 'object') {
    data.arena = { points: 0, wins: 0, losses: 0, challenges: 0, date: today,
      season: { week: seasonWeekKey(), points: 0, wins: 0, claimed: [] } };
  } else {
    if (!Number.isFinite(data.arena.points) || data.arena.points < 0) data.arena.points = 0;
    if (!Number.isFinite(data.arena.wins) || data.arena.wins < 0) data.arena.wins = 0;
    if (!Number.isFinite(data.arena.losses) || data.arena.losses < 0) data.arena.losses = 0;
    if (!Number.isFinite(data.arena.challenges) || data.arena.challenges < 0) data.arena.challenges = 0;
    if (!data.arena.date) data.arena.date = today;
    if (data.arena.date !== today) {
      data.arena.challenges = 0;
      data.arena.date = today;
    }
    // 上限裁剪，防止篡改存档写入超额次数
    if (data.arena.challenges > ARENA_DAILY_LIMIT) data.arena.challenges = ARENA_DAILY_LIMIT;

    // 赛季（自然周）：旧档补齐；跨周清零 season points/wins/claimed，历史总积分保留
    const week = seasonWeekKey();
    const sp = data.arena.season;
    if (!sp || typeof sp !== 'object' || sp.week !== week) {
      data.arena.season = { week, points: 0, wins: 0, claimed: [] };
    } else {
      if (!Number.isFinite(sp.points) || sp.points < 0) sp.points = 0;
      if (!Number.isFinite(sp.wins) || sp.wins < 0) sp.wins = 0;
      if (!Array.isArray(sp.claimed)) sp.claimed = [];
      sp.claimed = sp.claimed.filter((x: unknown) => typeof x === 'string');
    }
  }

  // 精灵蛋：旧档补齐；非法蛋 id 丢弃，进度裁剪到 [0, need]，最多持有 MAX_EGGS 枚
  if (!Array.isArray(data.eggs)) data.eggs = [];
  data.eggs = data.eggs
    .filter(e => e && isEggId(e.egg) && typeof e.uid === 'string')
    .map(e => {
      const need = EGGS[e.egg].need;
      const steps = Number.isFinite(e.steps) ? Math.max(0, Math.min(need, Math.floor(e.steps))) : 0;
      return { uid: e.uid, egg: e.egg, steps, need };
    })
    .slice(0, MAX_EGGS);

  return data;
}

export interface UserRow {
  uid: number;
  username: string;
  password: string;
  nickname: string;
  unionid: string | null;
  createdAt: number;
  /** 账号为 null；角色归属的账号 uid 写在 parentUid */
  parentUid?: number | null;
  /** 账号为 null；角色对玩家显示的名字 */
  roleName?: string | null;
}
export interface SaveRow { uid: number; version: number; data: SaveData; updatedAt: number; }

export interface Store {
  init(): Promise<void>;
  findUserByUsername(username: string): Promise<UserRow | null>;
  findUserByUnionid(unionid: string): Promise<UserRow | null>;
  findUserByUid(uid: number): Promise<UserRow | null>;
  createUser(u: Omit<UserRow, 'uid' | 'createdAt'>): Promise<UserRow>;
  /** 账号下的角色列表（按创建时间正序） */
  listCharacters(ownerUid: number): Promise<UserRow[]>;
  findCharacter(ownerUid: number, roleName: string): Promise<UserRow | null>;
  deleteCharacter(ownerUid: number, roleName: string): Promise<boolean>;
  getSave(uid: number): Promise<SaveRow | null>;
  putSave(uid: number, version: number, data: SaveData): Promise<SaveRow>;
  /** 原子乐观锁：仅当库中当前版本等于 expectedVersion 时写入 nextVersion，否则返回 null（冲突） */
  putSaveIfVersion(uid: number, expectedVersion: number, nextVersion: number, data: SaveData): Promise<SaveRow | null>;
}

/* ---------- 本地 JSON 文件实现 ---------- */
class LocalStore implements Store {
  private file = path.resolve(config.dataFile);
  private db: { users: UserRow[]; saves: SaveRow[]; seq: number } = { users: [], saves: [], seq: 1 };

  async init() {
    const dir = path.dirname(this.file);
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(this.file)) {
      try { this.db = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { /* 损坏则重建 */ }
    }
    // 旧文件兼容：未区分账号/角色的记录一律视为账号
    for (const u of this.db.users || []) {
      if (u.parentUid === undefined) u.parentUid = null;
      if (u.roleName === undefined) u.roleName = null;
    }
    this.flush();
    console.log(`[Store] 本地文件存储已就绪: ${this.file}`);
  }
  private flush() { fs.writeFileSync(this.file, JSON.stringify(this.db, null, 2)); }
  async findUserByUsername(u: string) { return this.db.users.find(x => x.username === u) || null; }
  async findUserByUnionid(u: string) { return this.db.users.find(x => x.unionid === u) || null; }
  async findUserByUid(uid: number) { return this.db.users.find(x => x.uid === uid) || null; }
  async createUser(u: Omit<UserRow, 'uid' | 'createdAt'>) {
    const row: UserRow = { parentUid: null, roleName: null, ...u, uid: this.db.seq++, createdAt: Date.now() };
    this.db.users.push(row); this.flush(); return row;
  }
  async listCharacters(ownerUid: number) {
    return this.db.users.filter(x => x.parentUid === ownerUid).sort((a, b) => a.createdAt - b.createdAt);
  }
  async findCharacter(ownerUid: number, roleName: string) {
    return this.db.users.find(x => x.parentUid === ownerUid && x.roleName === roleName) || null;
  }
  async deleteCharacter(ownerUid: number, roleName: string) {
    const row = this.db.users.find(x => x.parentUid === ownerUid && x.roleName === roleName);
    if (!row) return false;
    this.db.users = this.db.users.filter(x => x.uid !== row.uid);
    this.db.saves = this.db.saves.filter(x => x.uid !== row.uid);
    this.flush();
    return true;
  }
  async getSave(uid: number) { const row = this.db.saves.find(x => x.uid === uid); return row ? { ...row, data: ensureSaveShape(row.data) } : null; }
  async putSave(uid: number, version: number, data: SaveData) {
    let row = this.db.saves.find(x => x.uid === uid);
    if (!row) { row = { uid, version, data, updatedAt: Date.now() }; this.db.saves.push(row); }
    else { row.version = version; row.data = data; row.updatedAt = Date.now(); }
    this.flush(); return row;
  }
  async putSaveIfVersion(uid: number, expectedVersion: number, nextVersion: number, data: SaveData) {
    const row = this.db.saves.find(x => x.uid === uid);
    if ((row ? row.version : 0) !== expectedVersion) return null;
    return this.putSave(uid, nextVersion, data);
  }
}

/* ---------- MySQL 实现（mysql2） ---------- */
class MysqlStore implements Store {
  private pool: any;
  async init() {
    const mysql = require('mysql2/promise');
    this.pool = mysql.createPool({ ...config.mysql, waitForConnections: true, connectionLimit: 5 });
    await this.pool.execute(`
      CREATE TABLE IF NOT EXISTS users (
        uid INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(64) UNIQUE NOT NULL,
        password VARCHAR(128) NOT NULL DEFAULT '',
        nickname VARCHAR(64) NOT NULL,
        unionid VARCHAR(64) UNIQUE NULL,
        parent_uid INT NULL,
        role_name VARCHAR(64) NULL,
        created_at BIGINT NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    // 旧库升级：列已存在时忽略错误，保持幂等
    for (const sql of [
      'ALTER TABLE users ADD COLUMN parent_uid INT NULL',
      'ALTER TABLE users ADD COLUMN role_name VARCHAR(64) NULL',
      'ALTER TABLE users ADD INDEX idx_parent_uid (parent_uid)'
    ]) {
      try { await this.pool.execute(sql); } catch { /* duplicate column/index */ }
    }
    await this.pool.execute(`
      CREATE TABLE IF NOT EXISTS saves (
        uid INT PRIMARY KEY,
        version BIGINT NOT NULL,
        data JSON NOT NULL,
        updated_at BIGINT NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    console.log('[Store] MySQL 存储已就绪');
  }
  async findUserByUsername(u: string) {
    const [r]: any = await this.pool.execute('SELECT * FROM users WHERE username=?', [u]);
    return r[0] ? this.mapUser(r[0]) : null;
  }
  async findUserByUnionid(u: string) {
    const [r]: any = await this.pool.execute('SELECT * FROM users WHERE unionid=?', [u]);
    return r[0] ? this.mapUser(r[0]) : null;
  }
  async findUserByUid(uid: number) {
    const [r]: any = await this.pool.execute('SELECT * FROM users WHERE uid=?', [uid]);
    return r[0] ? this.mapUser(r[0]) : null;
  }
  private mapUser(r: any): UserRow {
    return {
      uid: r.uid, username: r.username, password: r.password, nickname: r.nickname,
      unionid: r.unionid, parentUid: r.parent_uid ?? null, roleName: r.role_name ?? null,
      createdAt: Number(r.created_at)
    };
  }
  async createUser(u: Omit<UserRow, 'uid' | 'createdAt'>) {
    const [res]: any = await this.pool.execute(
      'INSERT INTO users (username,password,nickname,unionid,parent_uid,role_name,created_at) VALUES (?,?,?,?,?,?,?)',
      [u.username, u.password, u.nickname, u.unionid, u.parentUid ?? null, u.roleName ?? null, Date.now()]
    );
    return { parentUid: null, roleName: null, ...u, uid: res.insertId, createdAt: Date.now() };
  }
  async listCharacters(ownerUid: number) {
    const [r]: any = await this.pool.execute('SELECT * FROM users WHERE parent_uid=? ORDER BY created_at ASC', [ownerUid]);
    return (r as any[]).map(x => this.mapUser(x));
  }
  async findCharacter(ownerUid: number, roleName: string) {
    const [r]: any = await this.pool.execute('SELECT * FROM users WHERE parent_uid=? AND role_name=? LIMIT 1', [ownerUid, roleName]);
    return r[0] ? this.mapUser(r[0]) : null;
  }
  async deleteCharacter(ownerUid: number, roleName: string) {
    const [r]: any = await this.pool.execute('SELECT uid FROM users WHERE parent_uid=? AND role_name=? LIMIT 1', [ownerUid, roleName]);
    if (!r[0]) return false;
    const uid = r[0].uid;
    await this.pool.execute('DELETE FROM saves WHERE uid=?', [uid]);
    await this.pool.execute('DELETE FROM users WHERE uid=?', [uid]);
    return true;
  }
  async getSave(uid: number) {
    const [r]: any = await this.pool.execute('SELECT * FROM saves WHERE uid=?', [uid]);
    if (!r[0]) return null;
    const data = typeof r[0].data === 'string' ? JSON.parse(r[0].data) : r[0].data;
    return { uid: r[0].uid, version: Number(r[0].version), data: ensureSaveShape(data), updatedAt: Number(r[0].updated_at) };
  }
  async putSave(uid: number, version: number, data: SaveData) {
    await this.pool.execute(
      'INSERT INTO saves (uid,version,data,updated_at) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE version=VALUES(version), data=VALUES(data), updated_at=VALUES(updated_at)',
      [uid, version, JSON.stringify(data), Date.now()]
    );
    return { uid, version, data, updatedAt: Date.now() };
  }
  async putSaveIfVersion(uid: number, expectedVersion: number, nextVersion: number, data: SaveData) {
    const now = Date.now();
    const json = JSON.stringify(data);
    const [res]: any = await this.pool.execute(
      'UPDATE saves SET version=?, data=?, updated_at=? WHERE uid=? AND version=?',
      [nextVersion, json, now, uid, expectedVersion]
    );
    if (res.affectedRows === 1) return { uid, version: nextVersion, data, updatedAt: now };
    // 首次保存（期望版本 0 且尚无记录）走 INSERT；并发插入时由主键冲突转为乐观锁冲突
    if (expectedVersion === 0) {
      try {
        await this.pool.execute('INSERT INTO saves (uid,version,data,updated_at) VALUES (?,?,?,?)',
          [uid, nextVersion, json, now]);
        return { uid, version: nextVersion, data, updatedAt: now };
      } catch (e: any) {
        if (e?.code === 'ER_DUP_ENTRY') return null;
        throw e;
      }
    }
    return null;
  }
}

export const store: Store = config.storage === 'mysql' ? new MysqlStore() : new LocalStore();
