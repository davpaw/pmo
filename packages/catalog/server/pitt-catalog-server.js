import { createServer } from 'node:http'
import { createPittCatalogApi } from './pitt-catalog-api.js'

const port = Number(process.env.CATALOG_API_PORT || 8787)
const handler = await createPittCatalogApi()
createServer(handler).listen(port, () => console.log(`Pitt Catalog API listening on http://127.0.0.1:${port}/api/catalog`))
