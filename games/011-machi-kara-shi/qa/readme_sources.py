#!/usr/bin/env python3
"""Count source URLs per README section and fail when a decision section cites none.
usage: python readme_sources.py games/<slug>/README.md [--min 1] [--skip "ライセンス,License,遊び方,操作"]
Sections are '## ' headings (### roll up into their ## parent). Prints one line per section: urls, has-local-ref.
Exit 1 if any non-skipped section has fewer than --min http(s) URLs (local paths like knowledge/x.md count as half-credit info only).
"""
import re, sys
args = sys.argv[1:]; path = args[0]
mn = int(args[args.index('--min') + 1]) if '--min' in args else 1
skip = (args[args.index('--skip') + 1] if '--skip' in args else '遊び方,操作,ライセンス,License,クレジット,ファイル,起動,動かし方,構成').split(',')
sec, cur = {}, '(top)'
for line in open(path, encoding='utf-8'):
    m = re.match(r'^##\s+(.*)', line)
    if m and not line.startswith('###'): cur = m.group(1).strip(); sec.setdefault(cur, []); continue
    sec.setdefault(cur, []).append(line)
bad = 0
for name, lines in sec.items():
    txt = ''.join(lines); urls = len(set(re.findall(r'https?://[^\s)>\]|`]+', txt)))
    local = len(re.findall(r'knowledge/[\w/.-]+\.md', txt))
    skipped = name == '(top)' or any(s and s in name for s in skip)
    flag = 'skip' if skipped else ('OK' if urls >= mn else 'NO-SOURCE')
    if flag == 'NO-SOURCE': bad += 1
    print(f'{flag:9} urls={urls:3} local={local:2}  {name}')
print(f'sections={len(sec)} without_sources={bad}')
sys.exit(1 if bad else 0)
