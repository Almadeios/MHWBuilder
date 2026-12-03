import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const repositories = { origin: 'Almadeios/MHWBuilder', desktop: 'Almadeios/MHWBuilder-Desktop' };
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const run = (command, args, capture = false) => {
    const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', stdio: capture ? 'pipe' : 'inherit' });
    if (result.error) { throw result.error; }
    if (result.status !== 0) { throw new Error(`${command} ${args.join(' ')} failed. ${result.stderr || ''}`); }
    return result.stdout?.trim() || '';
};
const git = (...args) => run('git', args, true);
const push = (...args) => run('git', [
    ...process.platform === 'win32' ? ['-c', 'credential.helper=manager'] : [], 'push', ...args
]);
const github = async endpoint => {
    const response = await fetch(`https://api.github.com/${endpoint}`, {
        headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(30000)
    });
    if (!response.ok) { throw new Error(`GitHub returned ${response.status}. Check the Actions links below and retry later.`); }
    return response.json();
};
const latestRun = async(repo, workflow, sha) => {
    const data = await github(`repos/${repo}/actions/workflows/${workflow}/runs?head_sha=${sha}&event=push&per_page=10`);
    return data.workflow_runs[0];
};
const waitForRun = async(repo, workflow, sha) => {
    console.log(`Waiting for https://github.com/${repo}/actions/workflows/${workflow}`);
    for (let attempt = 0; attempt < 20; attempt++) {
        const workflowRun = await latestRun(repo, workflow, sha);
        if (workflowRun) {
            console.log(`${workflowRun.name}: ${workflowRun.conclusion || workflowRun.status} — ${workflowRun.html_url}`);
            if (workflowRun.status === 'completed') {
                if (workflowRun.conclusion !== 'success') {
                    throw new Error(`Publication stopped: ${workflowRun.conclusion}. Open ${workflowRun.html_url} to see the failed step.`);
                }
                return;
            }
        } else { console.log('Waiting for GitHub to queue the workflow…'); }
        await new Promise(resolve => setTimeout(resolve, 60000));
    }
    throw new Error('GitHub is still running. Use npm run release:status; do not assume the update is live yet.');
};

const showStatus = async () => {
    for (const [remote, repo] of Object.entries(repositories)) {
        const workflow = remote === 'origin' ? 'static.yml' : 'desktop-release.yml';
        const data = await github(`repos/${repo}/actions/workflows/${workflow}/runs?per_page=1`);
        const workflowRun = data.workflow_runs[0];
        console.log(`${remote}: ${workflowRun?.conclusion || workflowRun?.status || 'No runs'} ${workflowRun?.html_url || ''}`);
    }
    const release = await github(`repos/${repositories.desktop}/releases/latest`);
    console.log(`Published desktop: ${release.tag_name} ${release.html_url}`);
    console.log('Website: https://almadeios.github.io/MHWBuilder/');
};

const publish = async version => {
    if (!/^\d+\.\d+\.\d+$/.test(version || '')) { throw new Error('Usage: npm run release -- 0.1.7 (choose a new version).'); }
    if (git('branch', '--show-current') !== 'main') { throw new Error('Switch to main before publishing.'); }
    for (const [remote, repo] of Object.entries(repositories)) {
        const url = git('remote', 'get-url', '--push', remote);
        if (![ `https://github.com/${repo}.git`, `https://github.com/${repo}`, `git@github.com:${repo}.git` ].includes(url)) {
            throw new Error(`Unexpected ${remote} destination: ${url}. Expected ${repo}.`);
        }
        run('git', ['fetch', remote, 'main']);
        const ancestor = spawnSync('git', ['merge-base', '--is-ancestor', `${remote}/main`, 'HEAD'], { cwd: root });
        if (ancestor.status !== 0) { throw new Error(`${remote}/main has changes missing locally. Sync those changes before publishing; no force push is used.`); }
    }
    const pkg = readJson('package.json');
    const currentParts = pkg.version.split('.').map(Number);
    const nextParts = version.split('.').map(Number);
    const differing = nextParts.findIndex((value, index) => value !== currentParts[index]);
    if (differing >= 0 && nextParts[differing] < currentParts[differing]) { throw new Error('The release version must not decrease.'); }
    const tag = `v${version}`;
    const existingRemoteTag = git('ls-remote', 'desktop', `refs/tags/${tag}`);
    const changes = git('status', '--short');
    if (existingRemoteTag && (changes || !existingRemoteTag.startsWith(git('rev-parse', 'HEAD')))) {
        throw new Error(`${tag} already exists. Choose a higher version for new changes; published tags are never moved.`);
    }
    console.log(`\nPublish ${tag} to BOTH public apps. All changes listed below will be committed and published.`);
    console.log(changes || '(No uncommitted changes)');
    console.log('Game data will be generated. GitHub runs the existing release checks; local test suites are not repeated.');
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    let answer;
    try { answer = await prompt.question('Type PUBLISH to continue: '); } finally { prompt.close(); }
    if (answer !== 'PUBLISH') { console.log('Cancelled. Nothing published.'); return; }
    run(process.execPath, ['scripts/game-data.mjs', 'generate']);
    if (pkg.version !== version) {
        pkg.version = version;
        const lock = readJson('package-lock.json');
        lock.version = version; lock.packages[''].version = version;
        fs.writeFileSync('package.json', `${JSON.stringify(pkg, null, 2)}\n`);
        fs.writeFileSync('package-lock.json', `${JSON.stringify(lock, null, 2)}\n`);
    }
    if (git('status', '--porcelain')) {
        if (existingRemoteTag) { throw new Error('Generated data changed for a published version. Choose a new version.'); }
        run('git', ['add', '--all']);
        run('git', ['commit', '-m', `Release ${tag}`]);
    }
    const sha = git('rev-parse', 'HEAD');
    push('origin', 'HEAD:refs/heads/main');
    await waitForRun(repositories.origin, 'static.yml', sha);
    const localTag = git('tag', '--list', tag);
    if (localTag && git('rev-list', '-n', '1', tag) !== sha) { throw new Error(`${tag} already points to another commit. Choose a new version.`); }
    if (!localTag) { run('git', ['tag', tag]); }
    push('--atomic', 'desktop', 'HEAD:refs/heads/main', `refs/tags/${tag}`);
    await waitForRun(repositories.desktop, 'desktop-release.yml', sha);
    const release = await github(`repos/${repositories.desktop}/releases/tags/${tag}`);
    if (release.draft || release.prerelease || !release.assets.some(asset => asset.name === 'latest.yml') ||
        !release.assets.some(asset => asset.name.endsWith('.exe'))) {
        throw new Error('The desktop release is missing its installer or update metadata. Check its release page.');
    }
    console.log(`\nBOTH UPDATES PUBLISHED\nWebsite: https://almadeios.github.io/MHWBuilder/\nDesktop: ${release.html_url}`);
};

try {
    if (process.argv[2] === '--status') { await showStatus(); } else { await publish(process.argv[2]); }
} catch (error) {
    console.error(`\nUpdate not confirmed: ${error.message}`);
    console.error('Website Actions: https://github.com/Almadeios/MHWBuilder/actions');
    console.error('Desktop Actions: https://github.com/Almadeios/MHWBuilder-Desktop/actions');
    console.error('Fix the reported issue before retrying. A successful push alone does not mean the app is live.');
    process.exitCode = 1;
}
