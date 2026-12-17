import test from 'node:test'
import assert from 'node:assert/strict'
import {splitMail,isMailSource} from '../src/mail-display.ts'

test('Gmail wraps and nests replies',()=>{
  const quote = 'On Wed, 16 Dec 2026, 15:09 Admin CSC via ZAMMAD-CSC, <agent@example.test> wrote:\nEm rep anh\nOn Tue, 15 Dec 2026, A wrote:\nOlder'
  assert.deepEqual(splitMail('Anh trả lời luồng mail\n\n'+quote),{reply:'Anh trả lời luồng mail',quote})
  assert.equal(splitMail('OK\r\nVào ngày 16 tháng 12, A\r\n<a@example.test> đã viết:\r\n> cũ').reply,'OK')
})

test('Outlook English and Vietnamese header groups',()=>{
  for(const quote of ['_______\nFrom: A\nSent: Wed\nTo: B\nSubject: RE\nold','Từ: A\nĐã gửi: T4\nĐến: B\nChủ đề: RE\nold','-----Original Message-----\nold']){
    assert.deepEqual(splitMail('OK\n'+quote),{reply:'OK',quote})
  }
})

test('leave ambiguous, inline and quote-only messages readable',()=>{
  for(const body of ['From: A\nSubject: B','Hey\nFrom: me\nTo: you','On Wed 16 A wrote:\nhello','OK\nOn Wed 16 A wrote:\n> question\nanswer','OK\n> 50GB']){
    assert.deepEqual(splitMail(body),{reply:body,quote:''})
  }
})

test('move only exact message.html email files to disclosures',()=>{
  assert.equal(isMailSource('email','MESSAGE.HTML'),true)
  assert.equal(isMailSource('note','message.html'),false)
  assert.equal(isMailSource('email','my-message.html'),false)
})
