import sys, subprocess, xml.etree.ElementTree as ET
target = sys.argv[1]
subprocess.run(['adb','shell','uiautomator','dump','/sdcard/u.xml'], check=False, capture_output=True)
subprocess.run(['adb','pull','/sdcard/u.xml','u.xml'], check=False, capture_output=True)
root = ET.parse('u.xml').getroot()
best = None
for n in root.iter('node'):
    label = n.get('content-desc') or n.get('text') or ''
    if label.strip() == target:
        b = n.get('bounds'); a = b.replace('][', ',').strip('[]').split(',')
        x1, y1, x2, y2 = map(int, a)
        cand = ((x1 + x2) // 2, (y1 + y2) // 2, n.get('clickable') == 'true')
        if best is None or (cand[2] and not best[2]): best = cand
if not best:
    print('NOT FOUND:', target); sys.exit(1)
print('TAP', target, best[0], best[1]); subprocess.run(['adb','shell','input','tap',str(best[0]),str(best[1])])
