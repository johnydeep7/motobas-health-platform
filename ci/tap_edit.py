import subprocess, xml.etree.ElementTree as ET
subprocess.run(['adb','shell','uiautomator','dump','/sdcard/u.xml'], check=False, capture_output=True)
subprocess.run(['adb','pull','/sdcard/u.xml','u.xml'], check=False, capture_output=True)
root = ET.parse('u.xml').getroot()
for n in root.iter('node'):
    cls = n.get('class') or ''
    if 'EditText' in cls:
        b = n.get('bounds'); a = b.replace('][', ',').strip('[]').split(',')
        x1, y1, x2, y2 = map(int, a)
        x, y = (x1 + x2) // 2, (y1 + y2) // 2
        print('TAP EDIT', x, y)
        subprocess.run(['adb','shell','input','tap',str(x),str(y)])
        sys.exit(0)
print('NOT FOUND: EditText'); sys.exit(1)
