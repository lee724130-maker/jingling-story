import { Injectable } from '@nestjs/common';
import { store } from '../common/store';
import { ERR, SaveData, SaveResult, SaveSubmitDto } from '../../../shared/types';

@Injectable()
export class PlayerService {
  async getSave(uid: number): Promise<SaveResult> {
    const row = await store.getSave(uid);
    if (!row) return { version: 0, data: null as any };
    return { version: row.version, data: row.data };
  }

  /** 乐观锁：由存储层原子比较 version，避免"先读后写"在多设备并发下被覆盖 */
  async submitSave(uid: number, dto: SaveSubmitDto): Promise<{ code: number; message: string; data: SaveResult | null }> {
    const row = await store.putSaveIfVersion(uid, dto.version, dto.version + 1, dto.data);
    if (!row) {
      const fresh = await store.getSave(uid);
      return { code: ERR.SAVE_CONFLICT, message: '存档已在其他设备更新', data: fresh ? { version: fresh.version, data: fresh.data } : null };
    }
    return { code: ERR.OK, message: 'ok', data: { version: row.version, data: row.data } };
  }
}
