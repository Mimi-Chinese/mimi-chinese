import sys,re
d=sys.argv[1]; h=open(f'{d}/index.html').read()
r=lambda f:open(f'{d}/{f}').read()
h=h.replace('<link rel="stylesheet" href="style.css">','<style>'+r('style.css')+'</style>')
for f in ['firebase-config.js','stories.min.js','convos.js','chars.js','fsrs.js','app.js']: h=h.replace(f'<script src="{f}"></script>','<script>'+r(f).replace('</script','<\\/script')+'</script>')
h=re.sub(r'<link rel="(manifest|icon)"[^>]*>\n','',h)
print(h)
