from pathlib import Path
import re
root=Path(__file__).resolve().parent
def read(name): return (root/name).read_text(encoding='utf8')
s=read('index.html')
s=re.sub(r'<link[^>]+style\.css[^>]*>',lambda m:'<style>'+read('style.css')+'</style>',s)
s=re.sub(r'<script src="([a-z]+\.js)">\s*</script>',lambda m:'<script>'+read(m[1])+'</script>',s)
assert '<script src=' not in s and '<style>' in s
(root.parent/'孔序.html').write_text(s,encoding='utf8')