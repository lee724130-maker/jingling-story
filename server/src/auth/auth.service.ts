import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'crypto';
import { store } from '../common/store';
import {
  AccountCharacter, AccountCharacterDto, LoginDto, LoginResult,
  RegisterDto, UserTokenPayload
} from '../../../shared/types';

function passwordHash(password: string): string {
  return createHash('sha256').update(password).digest('hex');
}

@Injectable()
export class AuthService {
  constructor(private jwt: JwtService) {}

  /** 仅查询账号是否存在，不自动创建 */
  async hasUser(username: string): Promise<boolean> {
    if (!username || !username.trim()) return false;
    const user = await store.findUserByUsername(username.trim());
    return !!user && !user.parentUid;
  }

  private tokenForAccount(uid: number, username: string): string {
    return this.jwt.sign({ uid, username, ownerUid: uid, isAccount: true } as UserTokenPayload);
  }

  private tokenForCharacter(uid: number, name: string, ownerUid: number): string {
    return this.jwt.sign({ uid, username: name, ownerUid, isAccount: false } as UserTokenPayload);
  }

  private ownerOf(token: string): number {
    const p = this.verify(token);
    const ownerUid = p.ownerUid ?? p.uid;
    if (!ownerUid) throw new Error('登录已过期，请重新登录');
    return ownerUid;
  }

  /** 注册账号：账号与角色分离，注册后还没有角色 */
  async register(dto: RegisterDto): Promise<LoginResult> {
    const username = (dto.username || '').trim();
    const password = dto.password || '';
    if (username.length < 2) throw new Error('账号名至少 2 个字符');
    if (password.length < 4) throw new Error('密码至少 4 位');
    if (await store.findUserByUsername(username)) throw new Error('账号已存在，请直接登录');
    const user = await store.createUser({
      username,
      password: passwordHash(password),
      nickname: username,
      unionid: null,
      parentUid: null,
      roleName: null
    });
    return { uid: user.uid, token: this.tokenForAccount(user.uid, user.username), nickname: user.nickname, isNewUser: true };
  }

  /**
   * 账号登录：必须校验密码。
   * legacy=true 仅用于 ?autostart=1 的旧自动化测试，保持“用户名即自动账号”的兼容行为。
   */
  async login(dto: LoginDto): Promise<LoginResult> {
    const username = (dto.username || '').trim();
    if (username.length < 2) throw new Error('账号名至少 2 个字符');

    if (dto.legacy) {
      let user = await store.findUserByUsername(username);
      let isNewUser = false;
      if (!user) {
        user = await store.createUser({
          username,
          password: '',
          nickname: username,
          unionid: null,
          parentUid: null,
          roleName: null
        });
        isNewUser = true;
      }
      return { uid: user.uid, token: this.tokenForAccount(user.uid, user.username), nickname: user.nickname, isNewUser };
    }

    const user = await store.findUserByUsername(username);
    if (!user || user.parentUid) throw new Error('账号不存在');
    if (!dto.password) throw new Error('请输入密码');
    const ok = user.password === passwordHash(dto.password) || user.password === dto.password;
    if (!ok) throw new Error('密码错误');
    return { uid: user.uid, token: this.tokenForAccount(user.uid, user.username), nickname: user.nickname, isNewUser: false };
  }

  /** 账号下的角色列表；每次进入选择页都由服务端签发新的角色 token */
  async listCharacters(accountToken: string): Promise<AccountCharacter[]> {
    const ownerUid = this.ownerOf(accountToken);
    const rows = await store.listCharacters(ownerUid);
    return Promise.all(rows.map(async row => {
      const name = row.roleName || row.nickname;
      const save = await store.getSave(row.uid);
      return {
        name,
        gender: save?.data?.profile?.gender || 'male',
        token: this.tokenForCharacter(row.uid, name, ownerUid),
        createdAt: row.createdAt,
        lastPlayedAt: save?.updatedAt || row.createdAt
      };
    }));
  }

  /** 在账号下新建角色；角色名只在本账号内唯一 */
  async createCharacter(accountToken: string, dto: AccountCharacterDto): Promise<AccountCharacter> {
    const ownerUid = this.ownerOf(accountToken);
    const name = (dto.name || '').trim();
    if (name.length < 2 || name.length > 12) throw new Error('角色名需 2-12 个字符');
    if (await store.findCharacter(ownerUid, name)) throw new Error('该账号下已有同名角色');
    const systemName = `role_${ownerUid}_${Date.now()}_${randomBytes(3).toString('hex')}`;
    const row = await store.createUser({
      username: systemName,
      password: '',
      nickname: name,
      unionid: null,
      parentUid: ownerUid,
      roleName: name
    });
    return {
      name,
      gender: dto.gender,
      token: this.tokenForCharacter(row.uid, name, ownerUid),
      createdAt: row.createdAt,
      lastPlayedAt: row.createdAt
    };
  }

  /** 选择账号下已有角色，返回该角色的专用 token */
  async selectCharacter(accountToken: string, name: string): Promise<AccountCharacter> {
    const ownerUid = this.ownerOf(accountToken);
    const row = await store.findCharacter(ownerUid, name.trim());
    if (!row) throw new Error('该账号下没有这个角色');
    const save = await store.getSave(row.uid);
    const roleName = row.roleName || row.nickname;
    return {
      name: roleName,
      gender: save?.data?.profile?.gender || 'male',
      token: this.tokenForCharacter(row.uid, roleName, ownerUid),
      createdAt: row.createdAt,
      lastPlayedAt: save?.updatedAt || row.createdAt
    };
  }

  async deleteCharacter(accountToken: string, name: string): Promise<boolean> {
    const ownerUid = this.ownerOf(accountToken);
    return store.deleteCharacter(ownerUid, name.trim());
  }

  /** 预留：微信登录（资质就绪后实现 code2session → unionid → uid） */
  async wxLogin(_provider: 'wx-mini' | 'wx-web', _code: string): Promise<LoginResult> {
    throw new Error('微信登录待资质就绪后开放，当前请使用账号密码登录');
  }

  verify(token: string): UserTokenPayload {
    return this.jwt.verify(token) as UserTokenPayload;
  }
}
