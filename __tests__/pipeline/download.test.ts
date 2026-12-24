import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { checkFile } from '@/pipeline/download'

describe('download checks', () => {
  let dir: string
  beforeAll(async () => { dir = await mkdtemp(path.join(tmpdir(), 'swantail-test-')) })
  afterAll(() => rm(dir, { recursive: true, force: true }))
  const check = async (name: string, text: string) => {
    await writeFile(path.join(dir, name), text)
    return checkFile(path.join(dir, name), ['season', 'week'], 1)
  }
  it('accepts a good file and explains a bad one', async () => {
    await expect(check('ok.csv', 'season,week,x\n2026,1,a\n')).resolves.toBeUndefined()
    await expect(check('empty.csv', '')).rejects.toThrow('empty.csv is empty')
    await expect(check('columns.csv', 'season,x\n1,2\n')).rejects.toThrow('missing columns: week')
    await expect(check('rows.csv', 'season,week\n')).rejects.toThrow('only 0 rows')
    await expect(check('page.parquet', '<html>')).rejects.toThrow('not a parquet file')
  })
})
