# mcp-arr-lite

[![GHCR](https://img.shields.io/badge/GHCR-ghcr.io/cuti27/mcp--arr--lite-blue)](https://github.com/cuti27/mcp-arr-lite/pkgs/container/mcp-arr-lite)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)

Servidor [MCP](https://modelcontextprotocol.io) ligero para **Radarr** y **Sonarr** con un pequeño conjunto de tools granulares y hechas a propósito. Proyecto no oficial.

## Por qué este proyecto

Los servidores MCP "arr" genéricos (como `Knuckles-Team/arr-mcp`) autogeneran **miles** de tools a partir de la API de Arr y le dan toda la superficie al LLM. `mcp-arr-lite` es lo contrario:

- **Tools granulares**: solo las operaciones necesarias para el flujo "¿me descargas X?" — lookup, add, buscar releases, grab — sin ruido de admin/config.
- **Lógica de indexer preferido**: las tools de búsqueda usan por defecto el indexer con menor prioridad numérica, determinista en vez de dependiente del prompt.
- **Pensado para HITL**: las tools de solo lectura (lookup, listar indexers) se pueden autoaprobar; add/search/grab requieren aprobación explícita del usuario.
- **Doble transporte**: stdio (npx) y HTTP (Docker).

### Comparación con Knuckles-Team/arr-mcp

| Aspecto | arr-mcp | mcp-arr-lite |
|---|---|---|
| Superficie de tools | 1123 tools generadas | 9 tools hechas a mano |
| Indexer preferido | Depende del prompt | Codificado en las tools de búsqueda |
| Apps | 6+ apps Arr | Radarr + Sonarr |
| Transportes | stdio | stdio + HTTP |
| Enfoque | Toda la API | Flujo de añadir y descargar |

## Tools

| Tool | Solo lectura | Descripción |
|---|---|---|
| `radarr_lookup` / `sonarr_lookup` | ✅ | Buscar película/serie por título, devuelve nombre + URL de carátula |
| `list_indexers` | ✅ | Listar indexers de una app, marcando el preferido |
| `radarr_add` / `sonarr_add` | ❌ | Añadir película/serie (opcionalmente dispara la búsqueda) |
| `radarr_search_releases` / `sonarr_search_releases` | ❌ | Buscar releases, usando por defecto el indexer preferido |
| `radarr_grab` / `sonarr_grab` | ❌ | Empezar la descarga de un release |

## Requisitos

- Node.js >= 20 (npx) o Docker (contenedor)
- Radarr y/o Sonarr con API key

## Instalación

### Docker Compose (recomendado)

```yaml
services:
  arr-mcp:
    image: ghcr.io/cuti27/mcp-arr-lite:latest
    restart: unless-stopped
    environment:
      - RADARR_URL=http://radarr:7878
      - RADARR_API_KEY=tu-api-key-de-radarr
      - SONARR_URL=http://sonarr:8989
      - SONARR_API_KEY=tu-api-key-de-sonarr
      - MCP_TRANSPORT=http
      - MCP_AUTH_TOKEN=tu-token-secreto
      - PORT=3000
      - HOST=0.0.0.0
      - LOG_LEVEL=info
```

Solo configura las apps que uses — Radarr y Sonarr son opcionales al arrancar; las tools de una app sin configurar devuelven un error.

### stdio (npx)

```bash
RADARR_URL=http://radarr:7878 \
RADARR_API_KEY=... \
SONARR_URL=http://sonarr:8989 \
SONARR_API_KEY=... \
MCP_TRANSPORT=stdio \
npx -y @cuti27/mcp-arr-lite
```

## Variables de entorno

Ver [.env.example](./.env.example). Obligatorias por app: `RADARR_URL` + `RADARR_API_KEY`, `SONARR_URL` + `SONARR_API_KEY`. `MCP_AUTH_TOKEN` es obligatoria con `MCP_TRANSPORT=http`.

## Seguridad

- El transporte HTTP aplica auth bearer, rate limiting (60 req/min/IP) y límite de body de 1 MB.
- Las API keys se redactan de los logs.
- Solo ejecutes el transporte HTTP con `MCP_AUTH_TOKEN` definido y detrás de un proxy con TLS.

## Licencia

MIT
