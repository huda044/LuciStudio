'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {normalizeEndpoint,validate,bins}=require('../agent-bridge.cjs');

test('module loads without Windows env vars or CLIs installed',()=>{
  assert.deepEqual(Object.keys(bins).sort(),['antigravity','claude','codex']);
  for(const value of Object.values(bins))assert.ok(value===undefined||typeof value==='string');
});

test('claude: strips Anthropic path suffixes, keeps custom prefix',()=>{
  assert.equal(normalizeEndpoint('claude','https://api.anthropic.com'),'https://api.anthropic.com');
  assert.equal(normalizeEndpoint('claude','https://api.anthropic.com/v1'),'https://api.anthropic.com');
  assert.equal(normalizeEndpoint('claude','https://api.anthropic.com/v1/messages'),'https://api.anthropic.com');
  assert.equal(normalizeEndpoint('claude','https://proxy.example.com/anthropic/v1/'),'https://proxy.example.com/anthropic');
  assert.equal(normalizeEndpoint('claude','https://proxy.example.com/anthropic/messages'),'https://proxy.example.com/anthropic');
  assert.equal(normalizeEndpoint('claude','http://127.0.0.1:20128/v1'),'http://127.0.0.1:20128');
});

test('codex: strips Responses suffixes but keeps the /v1 base',()=>{
  assert.equal(normalizeEndpoint('codex','https://api.openai.com/v1'),'https://api.openai.com/v1');
  assert.equal(normalizeEndpoint('codex','https://api.openai.com/v1/responses'),'https://api.openai.com/v1');
  assert.equal(normalizeEndpoint('codex','https://api.openai.com/v1/chat/completions'),'https://api.openai.com/v1');
  assert.equal(normalizeEndpoint('codex','http://localhost:20128/v1/responses/'),'http://localhost:20128/v1');
});

test('antigravity: strips Gemini version suffixes',()=>{
  assert.equal(normalizeEndpoint('antigravity','https://generativelanguage.googleapis.com'),'https://generativelanguage.googleapis.com');
  assert.equal(normalizeEndpoint('antigravity','https://generativelanguage.googleapis.com/v1beta'),'https://generativelanguage.googleapis.com');
  assert.equal(normalizeEndpoint('antigravity','https://proxy.example.com/gemini/v1'),'https://proxy.example.com/gemini');
});

test('endpoint validation rejects unsafe URLs',()=>{
  for(const provider of ['claude','codex','antigravity']){
    assert.throws(()=>normalizeEndpoint(provider,'http://example.com/v1'),/HTTPS or a loopback/);
    assert.throws(()=>normalizeEndpoint(provider,'https://example.com/v1?key=abc'),/Invalid base URL/);
    assert.throws(()=>normalizeEndpoint(provider,'https://example.com/v1#frag'),/Invalid base URL/);
    assert.throws(()=>normalizeEndpoint(provider,'https://user:pass@example.com/v1'),/Invalid base URL/);
    assert.throws(()=>normalizeEndpoint(provider,'https://example.com\\v1'),/Invalid base URL/);
    assert.throws(()=>normalizeEndpoint(provider,'not a url'),/Invalid base URL/);
    assert.throws(()=>normalizeEndpoint(provider,undefined),/Invalid base URL/);
  }
  assert.throws(()=>normalizeEndpoint('unknown','https://example.com'),/Unknown CLI provider/);
});

test('validate returns the normalized base and does not require the CLI',()=>{
  const data={provider:'claude',endpoint:'https://proxy.example.com/v1/messages',model:'claude-sonnet-4-5',apiKey:'sk-test',prompt:'Hello'};
  assert.equal(validate(data),'https://proxy.example.com');
});

test('validate rejects flag-injection models, empty keys and prompts',()=>{
  const data={provider:'codex',endpoint:'https://api.openai.com/v1',model:'gpt-5.4',apiKey:'sk-test',prompt:'Hello'};
  assert.throws(()=>validate({...data,model:'--help'}),/Invalid model ID/);
  assert.throws(()=>validate({...data,model:'-c'}),/Invalid model ID/);
  assert.throws(()=>validate({...data,model:''}),/Invalid model ID/);
  assert.throws(()=>validate({...data,apiKey:''}),/API key/);
  assert.throws(()=>validate({...data,apiKey:'has space'}),/API key/);
  assert.throws(()=>validate({...data,prompt:'  '}),/Invalid prompt/);
  assert.throws(()=>validate({...data,provider:'nope'}),/Unknown CLI provider/);
  assert.throws(()=>validate(null),/Invalid request/);
  assert.throws(()=>validate([data]),/Invalid request/);
});

test('validate probe mode needs only provider, endpoint and key',()=>{
  assert.equal(
    validate({provider:'antigravity',endpoint:'https://proxy.example.com/v1beta',apiKey:'k'},{probe:true}),
    'https://proxy.example.com'
  );
  assert.throws(()=>validate({provider:'antigravity',endpoint:'https://proxy.example.com'},{probe:true}),/API key/);
});
