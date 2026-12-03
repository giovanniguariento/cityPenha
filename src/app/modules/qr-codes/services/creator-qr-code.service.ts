import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiSuccessEnvelope } from '../../../shared/interface/home.interface';
import {
  CreatorQrCode,
  CreatorQrCodeCreate,
  CreatorQrCodePatch,
} from '../../../shared/interface/qr-code.interface';

@Injectable({ providedIn: 'root' })
export class CreatorQrCodeService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl.replace(/\/$/, '');

  create(body: CreatorQrCodeCreate): Observable<CreatorQrCode> {
    return this.http
      .post<ApiSuccessEnvelope<CreatorQrCode>>(`${this.api}/qr-codes`, body)
      .pipe(map((r) => r.data));
  }

  listMine(): Observable<CreatorQrCode[]> {
    return this.http
      .get<ApiSuccessEnvelope<CreatorQrCode[]>>(`${this.api}/qr-codes/mine`)
      .pipe(map((r) => r.data));
  }

  getMine(id: string): Observable<CreatorQrCode> {
    return this.http
      .get<ApiSuccessEnvelope<CreatorQrCode>>(`${this.api}/qr-codes/mine/${id}`)
      .pipe(map((r) => r.data));
  }

  updateMine(id: string, body: CreatorQrCodePatch): Observable<CreatorQrCode> {
    return this.http
      .patch<ApiSuccessEnvelope<CreatorQrCode>>(`${this.api}/qr-codes/mine/${id}`, body)
      .pipe(map((r) => r.data));
  }

  revokeMine(id: string): Observable<CreatorQrCode> {
    return this.http
      .delete<ApiSuccessEnvelope<CreatorQrCode>>(`${this.api}/qr-codes/mine/${id}`)
      .pipe(map((r) => r.data));
  }
}
