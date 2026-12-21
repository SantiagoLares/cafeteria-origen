import { randomBytes, timingSafeEqual } from 'crypto';
import type { NextFunction, Request, Response } from 'express';

import config from '../config';
import { leerCookies } from './sesion';

const COOKIE_CSRF = 'csrf';
const FORMATO_TOKEN = /^[a-f0-9]{64}$/;

/** Entrega el token (reusa el de la cookie si ya hay uno, para varias pestañas). */
export function emitirToken(req: Request, res: Response): string {
    const actual = leerCookies(req)[COOKIE_CSRF];
    const token =
        actual && FORMATO_TOKEN.test(actual) ? actual : randomBytes(32).toString('hex');

    res.cookie(COOKIE_CSRF, token, {
        httpOnly: true,
        secure: config.nodeEnv === 'production',
        sameSite: 'lax',
        path: '/',
    });
    return token;
}

/** Compara en tiempo constante (evita ataques por tiempo de respuesta). */
function iguales(a: string, b: string): boolean {
    const ba = Buffer.from(a);
    const bb = Buffer.from(b);
    return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/** Rechaza (403) toda petición que cambia estado sin un token CSRF válido. */
export function verificarCsrf(req: Request, res: Response, next: NextFunction) {
    const cookie = leerCookies(req)[COOKIE_CSRF];
    const enviado = req.get('X-CSRF-Token');

    if (!cookie || !FORMATO_TOKEN.test(cookie) || !enviado || !iguales(cookie, enviado)) {
        return res.status(403).json({ error: 'Token CSRF inválido o ausente.' });
    }
    next();
}
