import concurrent.futures, subprocess, pathlib, json, re, time
root=pathlib.Path(__file__).parent
files=sorted((root/'tests').glob('*.test.js'))
def run(p):
 try:
  res=subprocess.run(['node','--test',str(p)],cwd=root,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,timeout=30)
  out=res.stdout
  passnum=int(re.findall(r'^# pass (\d+)$',out,re.M)[-1]) if re.findall(r'^# pass (\d+)$',out,re.M) else None
  failnum=int(re.findall(r'^# fail (\d+)$',out,re.M)[-1]) if re.findall(r'^# fail (\d+)$',out,re.M) else None
  return (p.name,'ok' if res.returncode==0 else 'FAIL',passnum,failnum,out[-1300:])
 except subprocess.TimeoutExpired as e:return(p.name,'TIMEOUT',None,None,str(e))
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
 results=list(ex.map(run,files))
(root/'js_regression_results.json').write_text(json.dumps(results,indent=2))
for n,status,passed,failed,detail in results:
 print(f'{status:<8} {n:<42} {passed}/{(passed or 0)+(failed or 0)}')
 if status!='ok':print(detail[-550:])
print('TOTAL',sum(p or 0 for _,status,p,f,d in results if status=='ok'),'PASS FILES',sum(status=='ok' for n,status,p,f,d in results),'/',len(results))
