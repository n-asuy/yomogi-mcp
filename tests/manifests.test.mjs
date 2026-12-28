import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

const path = file => new URL('../' + file, import.meta.url);
const read = file => readFileSync(path(file), 'utf8');
const json = file => JSON.parse(read(file));
const server = json('server.json');
const pkg = json('package.json');
const readme = read('README.md');
const site = 'https://yomogi.ai';
const repo = 'https://github.com/n-asuy/yomogi-mcp';
const checklist = '../../../docs/business/20261228_yomogi_mcp_publish_checklist.md';

test('registry advertises only the Yomogi Streamable HTTP endpoint', () => {
  assert.equal(server.$schema, 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json');
  assert.equal(server.name, 'ai.yomogi/yomogi-mcp');
  assert.equal(server.title, 'Yomogi');
  assert.equal(server.version, '0.1.0');
  assert.match(server.description, /Yomogi/);
  assert.ok([...server.description].length <= 100);
  assert.equal(server.websiteUrl, site);
  assert.deepEqual(server.icons, [{ src: site + '/icon-512.png', mimeType: 'image/png' }]);
  assert.deepEqual(server.repository, { url: repo, source: 'github' });
  assert.deepEqual(server.remotes, [{ type: 'streamable-http', url: site + '/mcp' }]);
  assert.ok(!('packages' in server));
});

test('npm metadata, executable and distribution agree with the registry', () => {
  assert.equal(pkg.name, 'yomogi-mcp');
  assert.equal(pkg.version, server.version);
  assert.equal(pkg.mcpName, server.name);
  assert.equal(pkg.description, server.description);
  assert.equal(pkg.homepage, server.websiteUrl);
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.type, 'module');
  assert.deepEqual(pkg.engines, { node: '>=20' });
  assert.deepEqual(pkg.repository, { type: 'git', url: 'git+' + repo + '.git' });
  assert.deepEqual(pkg.bin, { 'yomogi-mcp': './bin/yomogi-mcp.mjs' });
  assert.deepEqual(pkg.files, ['bin', 'src', 'server.json', 'gemini-extension.json', 'README.md', 'LICENSE']);
  assert.deepEqual(pkg.scripts, {
    start: 'node ./bin/yomogi-mcp.mjs',
    test: 'node --test ./tests/*.test.mjs',
  });
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    assert.ok(!(field in pkg), field);
  }
});

test('runtime has no profile access or warning suppression', () => {
  assert.equal(existsSync(path('src/local-store.mjs')), false);
  for (const file of [pkg.bin[pkg.name], ...readdirSync(path('src')).map(name => 'src/' + name)]) {
    const code = read(file);
    assert.ok(code.trim(), file);
    assert.doesNotMatch(code, /node:(?:sqlite|fs)|local-store|DatabaseSync|process\.(?:env|emitWarning)/, file);
  }
});

test('Gemini uses the remote endpoint and Glama identifies the maintainer', () => {
  assert.deepEqual(json('gemini-extension.json'), {
    name: pkg.name,
    version: server.version,
    description: server.description,
    mcpServers: { yomogi: { httpUrl: server.remotes[0].url } },
  });
  assert.deepEqual(json('glama.json'), {
    $schema: 'https://glama.ai/mcp/schemas/server.json',
    maintainers: ['n-asuy'],
  });
});

test('Smithery launches stdio without profile settings', () => {
  assert.equal(read('smithery.yaml').trimEnd(), `startCommand:
  type: stdio
  configSchema:
    type: object
    properties: {}
  commandFunction: |-
    () => ({
      command: "node",
      args: ["bin/yomogi-mcp.mjs"],
      env: {}
    })`);
});

test('MIT license attributes Curino', () => {
  const license = read('LICENSE');
  assert.match(license, /^MIT License\n\nCopyright \(c\) 2026 Curino\n/);
  assert.match(license, /Permission is hereby granted, free of charge/);
  assert.match(license, /THE SOFTWARE IS PROVIDED "AS IS"/);
});

function includesAll(text, values) {
  for (const value of values) assert.ok(text.includes(value), 'Missing ' + value);
}

test('README links to the site and all four sections at both ends', () => {
  for (const section of [readme.split('## ')[0], readme.trim().split('\n').at(-1)]) {
    for (const suffix of ['', '/#recording', '/#voice-typing', '/#ownership', '/#teams']) {
      assert.ok(section.includes('](' + site + suffix + ')'), site + suffix);
    }
  }
});

function section(heading) {
  const body = readme.split('### ' + heading + '\n')[1];
  assert.ok(body, heading);
  return body.split(/^#{1,3} /m)[0];
}

function checkToolRows(body, expected) {
  const rows = body.split('\n').filter(line => line.startsWith('| `'));
  assert.equal(rows.length, Object.keys(expected).length);
  for (const [tool, args] of Object.entries(expected)) {
    const row = rows.find(line => line.startsWith('| `' + tool + '` |'));
    assert.ok(row, tool);
    const names = [...row.split('|')[2].matchAll(/`(\w+)`/g)].map(match => match[1]);
    assert.deepEqual(names.sort(), [...args].sort(), tool);
  }
}

test('README documents arguments and allowed values for the same three tools on both transports', () => {
  const guides = section('Public guides (HTTP and stdio)');
  checkToolRows(guides, {
    list_guides: ['category'],
    search_guides: ['query', 'category', 'limit'],
    get_guide: ['slug'],
  });
  includesAll(guides, ['`all`', '`overview`', '`meetings`', '`voice-typing`', '`privacy`', '`teams`', '`local-storage`']);
  includesAll(guides, ['1 to 200', '1 to 80', '1 to 20', 'defaults to 10']);
  assert.doesNotMatch(readme, /list_meetings|search_meetings|get_meeting|list_dictionary/);
});

test('README provides working CLI syntax and parseable client JSON', () => {
  includesAll(readme, [
    'claude mcp add --transport http yomogi ' + server.remotes[0].url,
    '`npx -y github:n-asuy/yomogi-mcp`',
  ]);
  const npmInstructions = readme.split('\n').filter(line => line.includes('npx -y yomogi-mcp'));
  assert.equal(npmInstructions.length, 1);
  assert.match(npmInstructions[0], /only after .*Yomogi .*official package on npm/);
  assert.ok(section('Claude Code').includes('claude mcp add --transport stdio yomogi -- npx -y github:n-asuy/yomogi-mcp'));
  const launch = { command: 'npx', args: ['-y', 'github:n-asuy/yomogi-mcp'] };
  for (const client of ['Claude Desktop', 'Cursor', 'VS Code']) {
    const block = section(client).match(/```json\n([\s\S]*?)\n```/);
    assert.ok(block, client);
    const expected = client === 'VS Code'
      ? { servers: { yomogi: { type: 'stdio', ...launch } } }
      : { mcpServers: { yomogi: launch } };
    assert.deepEqual(JSON.parse(block[1]), expected, client);
  }
});

test('README and manifests describe public guides only on Node.js 20+', () => {
  includesAll(readme, [server.description, 'Node.js 20 or later', 'same three tools', 'v0.1.2',
    'Neither connection reads your desktop profile', 'member export restrictions']);
  includesAll(server.description, ['Read-only', 'guides', 'shortcuts', 'privacy', 'team administration']);
  assert.doesNotMatch(server.description, /meeting notes|transcripts|dictionary/i);
  assert.doesNotMatch(readme, /YOMOGI_PROFILE|profileDir|node:sqlite|Node.js 22/);
});

if (existsSync(path(checklist))) {
  test('owner checklist gates registry publication on the live site and standalone repository', () => {
    const doc = read(checklist);
    assert.deepEqual(doc.match(/^## ゲート \d+/gm), [1, 2, 3, 4].map(n => '## ゲート ' + n));
    const [intro, deployment, github, registry, listings] = doc.split(/^## ゲート \d+/m);
    includesAll(intro, ['./assets/20261228_yomogi_mcp_architecture.svg', 'オーナーの公開承認']);
    includesAll(deployment, ['bun run build', 'pages deploy', server.icons[0].src, server.remotes[0].url]);
    assert.match(deployment, /bun run build[\s\S]*cd apps\/yomogi\/mcp && opdev npm test[\s\S]*wrangler pages deploy/);
    includesAll(deployment, ['dist/_worker.js', 'dist/icon-512.png', 'SKIP', 'Origin: https://evil.example',
      'MCP-Protocol-Version: 2099-01-01', '= 403', '= 400']);
    includesAll(github, ['git archive HEAD:', 'node --test', 'mcp-publisher validate',
      'gh repo create n-asuy/yomogi-mcp --public']);
    includesAll(registry, ['mcp-publisher login dns --domain yomogi.ai', 'mcp-publisher publish',
      'ai.yomogi%2Fyomogi-mcp', '"active"']);
    includesAll(listings, ['Glama', 'Gemini CLI', 'PulseMCP', '追記する場合のみ', 'npm publish --access public', 'Faq.tsx']);
    const smithery = listings.split('\n').find(line => line.includes('[Smithery]'));
    assert.ok(smithery, 'Missing Smithery checklist item');
    includesAll(smithery, ['任意の掲載確認', '選定方針', '掲載は保証されない', '未掲載でもゲート 4 の失敗とはしない']);
    assert.doesNotMatch(smithery, /自動同期/);
  });
}

function* files(dir = '') {
  for (const entry of readdirSync(path(dir), { withFileTypes: true })) {
    if (['.git', 'node_modules'].includes(entry.name)) continue;
    const file = dir + entry.name;
    if (entry.isDirectory()) yield* files(file + '/');
    else if (entry.isFile()) yield file;
  }
}

test('publication files and checklist contain no em dash, internal email or internal absolute path', () => {
  const forbidden = /\u2014|@(?:curino|skunc)|\/(?:Users|home|var\/folders|tmp|opt\/homebrew\/Cellar)\/|[a-z]:\\+Users\\+|~\/workspace\/|curino[-]marketing/iu;
  for (const file of files()) assert.doesNotMatch(read(file), forbidden, file);
  if (existsSync(path(checklist))) assert.doesNotMatch(read(checklist), forbidden, checklist);
});
