import { spawn } from 'node:child_process';

export const HOSTS_PERMITIDOS = ['localhost', '127.0.0.1'] as const;

export function probarConexion(host: typeof HOSTS_PERMITIDOS[number]): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const proceso = spawn('ping', ['-c', '3', host], {
      shell: false,
      timeout: 10000,
      stdio: 'ignore',
    });

    proceso.once('error', reject);
    proceso.once('close', codigo => resolve(codigo === 0 && !proceso.killed));
  });
}
