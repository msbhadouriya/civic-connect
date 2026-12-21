import { useEffect, useRef, useState } from "react";
import { useAuth } from "../auth/AuthProvider";
import { AvatarError, avatarMimeTypes, downloadAvatar, prepareAvatar, removeAvatar, replaceAvatar } from "../lib/avatar-storage";

export function useAvatar(owner:string,path:string|null) {
  const [image,setImage]=useState<{path:string;url:string}>();
  useEffect(()=>{
    let active=true;
    let objectUrl:string|undefined;
    setImage(undefined);
    if(path)void downloadAvatar(owner,path).then(blob=>{
      if(!active)return;
      objectUrl=URL.createObjectURL(blob);
      setImage({path,url:objectUrl});
    }).catch(()=>{ /* Initials remain visible if a private object cannot be retrieved. */ });
    return ()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[owner,path]);
  return image?.path===path?image?.url:undefined;
}

export function Avatar({name,source}: {name:string;source?:string}) {
  const [failed,setFailed]=useState<string>();
  const show=source && source!==failed;
  return <span className="cp-avatar" aria-hidden="true">
    {show?<img alt="" src={source} onError={()=>setFailed(source)}/>:name.slice(0,2).toUpperCase()}
  </span>;
}

export function AvatarControls() {
  const {profile,session,refreshProfile}=useAuth();
  const [image,setImage]=useState<Blob>();
  const [preview,setPreview]=useState<string>();
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [confirmRemove,setConfirmRemove]=useState(false);
  const locked=useRef(false);
  useEffect(()=>{
    if(!image){setPreview(undefined);return;}
    const url=URL.createObjectURL(image);
    setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[image]);

  async function run(label:string, action:()=>Promise<void>){
    if(locked.current)return;
    locked.current=true;setBusy(label);setError("");setMessage("");
    try{await action();}
    catch(err){
      const detail=err instanceof AvatarError?err.message:"The photo operation failed. Try again.";
      setError(detail+(err instanceof AvatarError && err.cleanupPending?" File cleanup is pending.":""));
    }finally{locked.current=false;setBusy("");}
  }

  function change(remove:boolean) {
    const id=session?.user.id;
    if(!id||!profile||profile.id!==id)return;
    const previous=profile.avatar_path;
    if(remove?!previous:!image)return;
    void run(remove?"Removing…":"Uploading…",async()=>{
      let result;
      try {
        result=remove ? await removeAvatar(id,previous!) : await replaceAvatar(id,previous,image!);
      } catch(error){
        // Reconcile stale or ambiguous requests without losing the visible draft.
        await refreshProfile().catch(()=>{});
        throw error;
      }
      setImage(undefined);setConfirmRemove(false);
      const refreshed=await refreshProfile().then(()=>true,()=>false);
      const completed=remove?"Profile photo removed.":"Profile photo saved.";
      setMessage(completed+(result.cleanupPending?" Previous file cleanup is pending.":"")+
        (refreshed?"":" Reload the page to refresh your photo."));
    });
  }

  return <div className="cp-avatar-controls cp-stack" aria-label="Profile photograph">
    <label>Choose profile photograph
      <input type="file" accept={avatarMimeTypes.join(",")} disabled={Boolean(busy)} onChange={event=>{
        const file=event.currentTarget.files?.[0];
        event.currentTarget.value="";
        if(!file)return;
        setImage(undefined);setConfirmRemove(false);
        void run("Preparing image…",async()=>setImage(await prepareAvatar(file)));
      }}/>
    </label>
    <p className="cp-meta">JPEG, PNG or WebP. Up to 2 MB.</p>
    {preview&&<div className="cp-row">
      <img className="cp-avatar-preview" src={preview} alt="New profile photo preview"/>
      <button type="button" className="cp-button" disabled={Boolean(busy)} onClick={()=>change(false)}>Upload Photo</button>
      <button type="button" className="cp-secondary" disabled={Boolean(busy)} onClick={()=>setImage(undefined)}>Cancel Preview</button>
    </div>}
    {profile?.avatar_path&&!preview&&(
      confirmRemove?<div className="cp-row">
        <p>Remove your current profile photo?</p>
        <button type="button" className="cp-button" disabled={Boolean(busy)} onClick={()=>change(true)}>Confirm Removal</button>
        <button type="button" className="cp-secondary" disabled={Boolean(busy)} onClick={()=>setConfirmRemove(false)}>Cancel</button>
      </div>:<button type="button" className="cp-secondary" disabled={Boolean(busy)} onClick={()=>setConfirmRemove(true)}>Remove Photo</button>
    )}
    {busy&&<p className="cp-note" role="status">{busy}</p>}
    {error&&<p className="cp-error" role="alert">{error}</p>}
    {message&&<p className="cp-note" role="status">{message}</p>}
  </div>;
}
