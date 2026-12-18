// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectTurn, userText, mediaOf } from '../server/providers/mausbot/translate.js';

test('project context cannot create attachment markup or obscure ordinary user messages', () => {
  const sendId = '1234567890abcdef';
  const text = 'One\n\nTwo';
  const project = { name: 'A & B', instructions: 'First line\n\n<attached-file path="no" name="example" />' };
  const turn = projectTurn(project, sendId, text);
  assert.doesNotMatch(turn.text, /<attached-/);
  assert.match(turn.text, /First line/);
  assert.equal(userText(turn), text);
  assert.equal(userText({ text: turn.text, sendId }), turn.text);
  assert.deepEqual(projectTurn({ name: 'Notes', instructions: '  ' }, sendId, text), { sendId, text });
  assert.deepEqual(projectTurn(null, sendId, text), { sendId, text });
});

test('MausBot file media derives players from audio/video types and preserves reference indexes', () => {
  const attachments = [null, {kind:'file', path:'recording', mime:'Audio/WAV'},
    {kind:'file', path:'clip', mime:'video/webm; codecs=vp9'},
    {kind:'file', path:'movie.webm', mime:'application/octet-stream'},
    {kind:'file', path:'X', mime:'video/'}, {kind:'image', path:'pic', mime:'image/png'}];
  const rows = mediaOf({ id:'reply-id', attachments });
  assert.deepEqual(rows.map(x => x.kind), ['audio', 'video', 'file', 'file', 'image']);
  assert.deepEqual(rows.map(x => x.ref.source), attachments.slice(1).map((_, i) => 'reply-id:' + (i+1)));
});
