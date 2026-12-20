# Sesión 1 en ChatGPT — Especificaciones (SDD)

- Integrante: Santiago Lares (Integrante 3).
- Fecha: 20/12/2026.
- Asistente: ChatGPT.
- Rama: feat/barra.
- Commit asociado: 3ce9cac.
- PR asociado: #17.

## Contexto

Migración de Cafetería Origen de REST a GraphQL.
El integrante 3 tiene asignada la funcionalidad 6,
las fallas de seguridad 27 y 30 y las pruebas E2E.

La asistencia se realizó desde una conversación de ChatGPT,
porque la extensión de Codex en VSCode informó que se había
alcanzado el límite de uso.

Este documento contiene un registro parcial de la conversación
y evidencia de los resultados obtenidos.

## Extractos del usuario

"metoca el integrante 3, porque el 2 lo uso mi compañero"

"okey primero que nada tengo que clonarlo, asique arranquemos paso a paso"

"vengo con este chat solo, pero tengo codex en vscode"

## Trabajo realizado

Se definieron tres cambios OpenSpec:

- graphql-barra.
- graphql-seguridad-profundidad.
- graphql-seguridad-campos.

Cada cambio contiene proposal.md, design.md, tasks.md
y su correspondiente spec.md con criterios de aceptación.

Se especificaron:

- Cola de pedidos y permisos por rol.
- Transiciones válidas de estados.
- Pantalla de barra y migración del panel.
- Reset y seed exclusivos del entorno de pruebas.
- Recorridos E2E de cliente y barista.
- Profundidad máxima de seis niveles.
- Autorización del campo Mesa.pedidos.

## Corrección de formato

La validación inicial de OpenSpec presentó advertencias
porque los escenarios no utilizaban las palabras clave
WHEN y THEN reconocidas por el validador.

Se corrigió el formato sin modificar el comportamiento
funcional especificado.

## Evidencia de validación

Change 'graphql-barra' is valid
Change 'graphql-seguridad-profundidad' is valid
Change 'graphql-seguridad-campos' is valid

## Integración

Las especificaciones se incorporaron a master mediante
el PR #17, antes de comenzar la implementación TDD.

El integrante realizó el merge de su propio PR.
No se afirma que haya existido una revisión independiente.

