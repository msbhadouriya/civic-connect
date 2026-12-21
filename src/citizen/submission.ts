async function fingerprint(data: BufferSource) {
  const digest=await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), byte=>byte.toString(16).padStart(2,"0")).join("");
}

function operationKey(storageKey:string){
  const fresh=crypto.randomUUID();
  try{
    const existing=sessionStorage.getItem(storageKey);
    if(existing&&/^[0-9a-f-]{36}$/i.test(existing))return existing;
    sessionStorage.setItem(storageKey,fresh);
  }catch{ /* In-memory retry remains available when tab storage is restricted. */ }
  return fresh;
}

export async function complaintOperation(owner:string,body:object){
  const hash=await fingerprint(new TextEncoder().encode(JSON.stringify(body)));
  const storageKey="civic.pending-report."+owner+"."+hash;
  return {key:operationKey(storageKey),clear:()=>{try{sessionStorage.removeItem(storageKey);}catch{}}};
}

export async function evidenceOperation(owner:string,complaintId:string,file:File){
  const hash=await fingerprint(await file.arrayBuffer());
  return operationKey("civic.pending-evidence."+owner+"."+complaintId+"."+hash);
}

export function clearPendingOperations(owner:string){
  try{
    for(let index=sessionStorage.length-1;index>=0;index--){
      const key=sessionStorage.key(index);
      if(key?.startsWith("civic.pending-report."+owner+".")||key?.startsWith("civic.pending-evidence."+owner+".")){
        sessionStorage.removeItem(key);
      }
    }
  }catch{ /* There is no accessible tab storage to clear. */ }
}
