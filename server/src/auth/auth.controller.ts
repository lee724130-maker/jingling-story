import { Body, Controller, Delete, Get, Post, Query, Req, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { ApiResponse, AccountCharacter, AccountCharacterDto, LoginDto, LoginResult, RegisterDto } from '../../../shared/types';

@Controller('api/auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  private accountToken(req: any): string {
    return (req.headers.authorization || '').replace('Bearer ', '');
  }

  @Get('exists')
  async exists(@Query('username') username: string): Promise<ApiResponse<{ exists: boolean }>> {
    return { code: 0, message: 'ok', data: { exists: await this.auth.hasUser(username) } };
  }

  @Post('register')
  async register(@Body() dto: RegisterDto): Promise<ApiResponse<LoginResult>> {
    try {
      return { code: 0, message: 'ok', data: await this.auth.register(dto) };
    } catch (e: any) {
      return { code: 3001, message: e.message, data: null as any };
    }
  }

  @Post('login')
  async login(@Body() dto: LoginDto): Promise<ApiResponse<LoginResult>> {
    try {
      return { code: 0, message: 'ok', data: await this.auth.login(dto) };
    } catch (e: any) {
      return { code: 3001, message: e.message, data: null as any };
    }
  }

  @Get('characters')
  async characters(@Req() req: any): Promise<ApiResponse<AccountCharacter[]>> {
    try {
      return { code: 0, message: 'ok', data: await this.auth.listCharacters(this.accountToken(req)) };
    } catch (e: any) {
      return { code: 3001, message: e.message, data: [] };
    }
  }

  @Post('characters')
  async createCharacter(@Req() req: any, @Body() dto: AccountCharacterDto): Promise<ApiResponse<AccountCharacter>> {
    try {
      return { code: 0, message: 'ok', data: await this.auth.createCharacter(this.accountToken(req), dto) };
    } catch (e: any) {
      return { code: 3001, message: e.message, data: null as any };
    }
  }

  @Post('characters/select')
  async selectCharacter(@Req() req: any, @Body() body: { name: string }): Promise<ApiResponse<AccountCharacter>> {
    try {
      return { code: 0, message: 'ok', data: await this.auth.selectCharacter(this.accountToken(req), body.name) };
    } catch (e: any) {
      return { code: 3001, message: e.message, data: null as any };
    }
  }

  @Delete('characters')
  async deleteCharacter(@Req() req: any, @Query('name') name: string): Promise<ApiResponse<{ ok: boolean }>> {
    try {
      const ok = await this.auth.deleteCharacter(this.accountToken(req), name);
      return { code: ok ? 0 : 3001, message: ok ? 'ok' : '角色不存在', data: { ok } };
    } catch (e: any) {
      return { code: 3001, message: e.message, data: { ok: false } };
    }
  }

  @Post('wx-mini/login')
  async wxMini(@Body() body: { code: string }): Promise<ApiResponse<LoginResult>> {
    try { return { code: 0, message: 'ok', data: await this.auth.wxLogin('wx-mini', body.code) }; }
    catch (e: any) { return { code: 3001, message: e.message, data: null as any }; }
  }

  @Post('wx-web/login')
  async wxWeb(@Body() body: { code: string }): Promise<ApiResponse<LoginResult>> {
    try { return { code: 0, message: 'ok', data: await this.auth.wxLogin('wx-web', body.code) }; }
    catch (e: any) { return { code: 3001, message: e.message, data: null as any }; }
  }

  @Get('me')
  me(@Req() req: any): ApiResponse<any> {
    const token = this.accountToken(req);
    try { return { code: 0, message: 'ok', data: this.auth.verify(token) }; }
    catch { throw new UnauthorizedException('登录已过期'); }
  }
}
