import { describe, expect, it } from 'vitest'

import { DatabaseTarget } from './database-target'

describe('DatabaseTarget', () => {
  it('quando o host e o compose de teste, aceita', () => {
    expect(
      DatabaseTarget.refusal(
        'mongodb://u:p@127.0.0.1:27117/lowcodejs_test?authSource=admin',
        'e2e',
      ),
    ).toBeNull()
    expect(DatabaseTarget.isLocal('mongodb://localhost/x')).toBe(true)
    expect(DatabaseTarget.isLocal('mongodb://[::1]:27017/x')).toBe(true)
  })

  it('quando o host e remoto, recusa mesmo com NODE_ENV=development', () => {
    expect(
      DatabaseTarget.refusal(
        'mongodb://u:p@db.prod.example.com:27017/lowcodejs',
        'seed',
      ),
    ).toMatch(/db\.prod\.example\.com/)
    expect(
      DatabaseTarget.isLocal('mongodb+srv://u:p@cluster.mongodb.net/x'),
    ).toBe(false)
  })

  it('quando um dos hosts do replica set e remoto, recusa', () => {
    expect(
      DatabaseTarget.isLocal('mongodb://127.0.0.1:1,10.0.0.5:2/x?replicaSet=r'),
    ).toBe(false)
  })

  it('quando a senha tem arroba, olha o host depois do ultimo arroba', () => {
    expect(DatabaseTarget.isLocal('mongodb://u:p%40@evil.com/x')).toBe(false)
    expect(DatabaseTarget.isLocal('mongodb://u:p@x@127.0.0.1/x')).toBe(true)
  })
})
