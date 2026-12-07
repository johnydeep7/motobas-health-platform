import sys
needle = sys.argv[1]
data = open('u.xml', encoding='utf-8').read()
if needle in data:
    print('PASS: found', needle); sys.exit(0)
print('FAIL: missing', needle); sys.exit(1)
