import { z } from 'zod';
import { HOSTS_PERMITIDOS, probarConexion } from '../../services/conexion.service';
import * as reportes from '../../services/reportes.service';
import * as usuarios from '../../services/usuarios.service';
import type { Rol as RolBase } from '../../tipos';
import { parsearIdEntero, TIPOS_PERMITIDOS, VARIEDADES_PERMITIDAS } from '../../validacion';
import { exigirRol, exigirSesion } from '../autorizacion';
import { errorApi } from '../errores';
import type { Resolvers, Rol } from '../generated/tipos';
import { validar, validarPaginacion } from '../validacion';
import { TIPO_A_GQL } from './producto';

const HostSchema = z.enum(HOSTS_PERMITIDOS, 'Host no permitido.');
const OrigenSchema = z.enum(VARIEDADES_PERMITIDAS, 'Origen no permitido.');
const TipoSchema = z.enum(TIPOS_PERMITIDOS);
const FechaSchema = z.iso.date('Fecha inválida. Usá AAAA-MM-DD.')
  .refine(fecha => !fecha.startsWith('0000-'), 'Año inválido.')
  .nullish();
const RangoSchema = z.object({ desde: FechaSchema, hasta: FechaSchema })
  .refine(({ desde, hasta }) => !desde || !hasta || desde <= hasta,
    'La fecha inicial no puede ser posterior a la final.');

const rolesBase: Record<Rol, RolBase> = {
  ADMIN: 'admin',
  BARISTA: 'barista',
  MOZO: 'mozo',
  CLIENTE: 'cliente',
};

const CambioRolSchema = z.object({
  usuarioId: z.string().transform(parsearIdEntero)
    .pipe(z.number('ID de usuario inválido.').max(2147483647, 'ID de usuario inválido.')),
  rol: z.enum(['ADMIN', 'BARISTA', 'MOZO', 'CLIENTE'], 'Rol inválido.'),
});

const ContrasenaSchema = z.string()
  .refine(clave => Array.from(clave).length >= 8, 'La contraseña debe tener al menos 8 caracteres.')
  .refine(clave => /\S/u.test(clave), 'La contraseña no puede contener solo espacios.')
  .refine(clave => Buffer.byteLength(clave, 'utf8') <= 72, 'La contraseña supera los 72 bytes UTF-8.');

export const resolversAdmin: Resolvers = {
  Query: {
    facturacion: async (_raiz, _args, ctx) => {
      exigirRol(ctx, 'admin');
      const { facturado, pedidos } = await reportes.facturacion();
      return { facturado: Number(facturado), pedidos: Number(pedidos) };
    },
    cantidadVendidaPorTipo: async (_raiz, _args, ctx) => {
      exigirRol(ctx, 'admin');
      const cantidades = await reportes.cantidadVendidaPorTipo();
      return Object.entries(cantidades).map(([tipo, unidades]) => ({
        tipo: TIPO_A_GQL[TipoSchema.parse(tipo)], unidades,
      }));
    },
    productoMasVendido: async (_raiz, _args, ctx) => {
      exigirRol(ctx, 'admin');
      const producto = await reportes.masVendido();
      if (!producto) return null;
      const { id, nombre, tipo, unidades } = producto;
      return { id: String(id), nombre, tipo: TIPO_A_GQL[tipo], unidades: Number(unidades) };
    },
    ticketPromedio: async (_raiz, _args, ctx) => {
      exigirRol(ctx, 'admin');
      const { promedio } = await reportes.ticketPromedio(2);
      return { promedio: Number(promedio) };
    },
    ventasPorVariedad: async (_raiz, args, ctx) => {
      exigirRol(ctx, 'admin');
      const origen = validar(OrigenSchema, args.origen);
      const ventas = await reportes.ventasPorVariedad(origen, validarPaginacion(args));
      return ventas.map(({ nombre, unidades, total }) => ({
        origen, nombre, unidades: Number(unidades), total: Number(total),
      }));
    },
    reportePorOrigen: (_raiz, args, ctx) => {
      exigirRol(ctx, 'admin');
      const { desde, hasta } = validar(RangoSchema, args);
      return reportes.reportePorOrigen(desde, hasta);
    },
    usuarios: (_raiz, args, ctx) => {
      exigirRol(ctx, 'admin');
      return usuarios.listar(validarPaginacion(args));
    },
  },
  Mutation: {
    probarConexion: (_raiz, { host }, ctx) => {
      exigirRol(ctx, 'admin');
      return probarConexion(validar(HostSchema, host));
    },
    cambiarRol: async (_raiz, args, ctx) => {
      const admin = exigirRol(ctx, 'admin');
      const { usuarioId, rol } = validar(CambioRolSchema, args);
      if (usuarioId === admin.id) {
        throw errorApi('FORBIDDEN', 'No podés modificar tu propio rol.');
      }
      const usuario = await usuarios.cambiarRol(usuarioId, rolesBase[rol]);
      if (!usuario) throw errorApi('NOT_FOUND', 'Usuario no encontrado.');
      return usuario;
    },
    cambiarContrasena: async (_raiz, { nueva }, ctx) => {
      const usuario = exigirSesion(ctx);
      const clave = validar(ContrasenaSchema, nueva);
      const actualizado = await usuarios.cambiarPassword(usuario.id, clave);
      if (!actualizado) throw errorApi('NOT_FOUND', 'Usuario no encontrado.');
      return true;
    },
  },
};
