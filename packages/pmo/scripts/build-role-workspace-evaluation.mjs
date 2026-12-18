#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildRoleWorkspaceCorpus } from '../../../src/contracts/role-workspace-evaluation.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../../..')
const out = path.join(root, 'src/contracts/role-workspace-evaluation.generated.json')
const corpus = buildRoleWorkspaceCorpus()
fs.writeFileSync(out, `${JSON.stringify(corpus, null, 2)}\n`)
console.log(`wrote ${out}: ${corpus.questions.length} questions, ${corpus.matrix.eligibleCellCount} eligible cells`)
