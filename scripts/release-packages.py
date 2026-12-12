"""Package a clean checkout and its matching static build for distribution."""
import hashlib
import json
from pathlib import Path
import subprocess
from zipfile import ZipFile, ZIP_DEFLATED


def git(*args):
    return subprocess.check_output(['git', *args]).decode().strip()


def package():
    head = git('rev-parse', 'HEAD')
    if git('status', '--porcelain', '--untracked-files=no'):
        raise RuntimeError('Commit tracked changes before packaging')
    dist = Path('dist')
    release = json.loads((dist / 'release.json').read_text(encoding='utf-8'))
    version = json.loads(Path('package.json').read_text(encoding='utf-8'))['version']
    if release['commit'] != head or release['version'] != version:
        raise RuntimeError('Build and checkout do not match')
    main = dist / release['main'].lstrip('/')
    if hashlib.sha256(main.read_bytes()).hexdigest() != release['mainSHA256']:
        raise RuntimeError('Main bundle checksum mismatch')
    out = Path('test-results/releases')
    out.mkdir(parents=True, exist_ok=True)
    prefix = f'crowns-{version}-{head[:12]}'
    source = out / f'{prefix}-source.zip'
    static = out / f'{prefix}-static.zip'
    git('archive', '--format=zip', f'--output={source}', head, '--', '.', ':(exclude)artifacts')
    with ZipFile(static, 'w', ZIP_DEFLATED) as bundle:
        for path in sorted(dist.rglob('*')):
            if path.is_file():
                bundle.write(path, path.relative_to(dist).as_posix())
    checks = []
    for archive, required in [(source, ['package.json', 'src/main.js', 'server/index.js']),
                              (static, ['index.html', 'release.json', release['main'].lstrip('/')])]:
        with ZipFile(archive) as bundle:
            bad = bundle.testzip()
            if bad or not set(required).issubset(bundle.namelist()):
                raise RuntimeError(f'Bad package {archive} ({bad or "missing entries"})')
        checks.append(f'{hashlib.sha256(archive.read_bytes()).hexdigest()}  {archive.name}')
    (out / f'{prefix}-SHA256SUMS.txt').write_text('\n'.join(checks)+'\n', encoding='ascii')
    print(*checks, sep='\n')


if __name__ == '__main__':
    package()
