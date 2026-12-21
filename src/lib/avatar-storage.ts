import { getSupabaseClient } from "./supabase";

export const avatarMimeTypes = ["image/jpeg", "image/png", "image/webp"] as const;
const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
type ImageMime = typeof avatarMimeTypes[number];
const maxFileSize = 2_097_152;
const bucket = "avatars";
const filename = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/;

export class AvatarError extends Error {
  constructor(message: string, readonly cleanupPending = false) {
    super(message);
    this.name = "AvatarError";
  }
}

function validPath(owner: string, path: string) {
  const segments=path.split("/");
  return segments.length===2 && segments[0]===owner && filename.test(segments[1]);
}

async function imageSignature(file: File): Promise<ImageMime | undefined> {
  const header = new Uint8Array(await file.slice(0,12).arrayBuffer());
  const ascii = (from:number,to:number) => String.fromCharCode(...header.slice(from,to));
  if(header[0]===0xff && header[1]===0xd8 && header[2]===0xff) return "image/jpeg";
  if(header[0]===0x89 && ascii(1,4)==="PNG" && header[4]===13 && header[5]===10 && header[6]===26 && header[7]===10) return "image/png";
  if(ascii(0,4)==="RIFF" && ascii(8,12)==="WEBP") return "image/webp";
}

export async function prepareAvatar(file: File): Promise<Blob> {
  if (!file.size) throw new AvatarError("Choose a non-empty image.");
  if (file.size > maxFileSize) throw new AvatarError("Choose an image of 2 MB or less.");
  const mime=await imageSignature(file);
  const suffix=file.name.split(".").pop()?.toLowerCase();
  if(!mime || file.type!==mime || (suffix!==extensions[mime] && !(mime==="image/jpeg"&&suffix==="jpeg"))) {
    throw new AvatarError("Choose a JPEG, PNG, or WebP image with a matching extension.");
  }

  let image: ImageBitmap;
  try {image=await createImageBitmap(file);}
  catch {throw new AvatarError("The selected image could not be decoded.");}
  try{
    const { width, height }=image;
    if(!width || !height || width>8192 || height>8192 || width*height>24_000_000) {
      throw new AvatarError("Choose a smaller image with valid dimensions.");
    }
    const scale=Math.min(1,512/Math.max(width,height));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
    const context=canvas.getContext("2d");
    if(!context)throw new AvatarError("Image preparation is unavailable in this browser.");
    context.drawImage(image,0,0,canvas.width,canvas.height);
    // WebP preserves transparency. Browsers without WebP encoding fall back to PNG.
    const optimized=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,mime==="image/jpeg"?"image/jpeg":"image/webp",0.84));
    if(!optimized?.size || optimized.size>maxFileSize || !avatarMimeTypes.includes(optimized.type as ImageMime)){
      throw new AvatarError("The image could not be prepared within the upload limit.");
    }
    return optimized;
  }finally{image.close();}
}

async function requireOwner(expectedOwner: string) {
  const {data,error}=await getSupabaseClient().auth.getUser();
  if(error || data.user?.id!==expectedOwner || !data.user.email_confirmed_at){
    throw new AvatarError("Your session could not be verified. Sign in and try again.");
  }
  return data.user.id;
}

function recordCleanup(owner: string, path: string) {
  try{
    const key="civic-connect.avatar.cleanup."+owner;
    const prior: string[]=JSON.parse(localStorage.getItem(key)??"[]");
    localStorage.setItem(key,JSON.stringify([...new Set([...prior,path])].slice(-25)));
  }catch{ /* The user still sees the cleanup notice if storage is unavailable. */ }
}

async function cleanup(owner:string,path:string):Promise<boolean> {
  if(!validPath(owner,path))return false;
  try {
    const {data,error}=await getSupabaseClient().storage.from(bucket).remove([path]);
    if(!error && data?.some(object=>object.name===path))return true;
  } catch { /* Keep a private maintenance reference, without logging it. */ }
  recordCleanup(owner,path);
  return false;
}

async function setPath(expected:string|null,next:string|null) {
  const {data,error}=await getSupabaseClient().rpc("civic_set_avatar", {
    ...(expected!==null&&{expected_path:expected}),
    ...(next!==null&&{new_path:next}),
  });
  if(error || !data)throw new AvatarError("Your photo could not be saved. Refresh your profile before retrying.");
}

export async function replaceAvatar(expectedOwner:string, previous:string|null, image:Blob) {
  const owner=await requireOwner(expectedOwner);
  const extension=extensions[image.type as ImageMime];
  if(!Object.prototype.hasOwnProperty.call(extensions,image.type)||!image.size||image.size>maxFileSize)throw new AvatarError("Choose a valid image within the upload limit.");
  const path=`${owner}/${crypto.randomUUID()}.${extension}`;
  const {error}=await getSupabaseClient().storage.from(bucket).upload(path,image,{contentType:image.type,upsert:false,cacheControl:"300"});
  if(error){
    // A transport failure can be ambiguous. Record the unique candidate for maintenance.
    recordCleanup(owner,path);
    throw new AvatarError("The upload could not be confirmed. Your previous photo has been kept.");
  }
  try{await setPath(previous,path);}
  catch {
    // The database blocks deletion if a timed-out RPC already attached this object.
    const removed=await cleanup(owner,path);
    throw new AvatarError("The photo update could not be confirmed. Refresh your profile before retrying.",!removed);
  }
  return {cleanupPending:previous ? !await cleanup(owner,previous) : false};
}

export async function removeAvatar(expectedOwner:string, previous:string) {
  const owner=await requireOwner(expectedOwner);
  await setPath(previous,null);
  return {cleanupPending:!await cleanup(owner,previous)};
}

export async function downloadAvatar(owner:string, path:string):Promise<Blob> {
  if(!validPath(owner,path))throw new AvatarError("The saved image path is invalid.");
  const {data,error}=await getSupabaseClient().storage.from(bucket).download(path);
  if(error || !data || data.size>maxFileSize || !avatarMimeTypes.includes(data.type as ImageMime)){
    throw new AvatarError("The saved photo is unavailable.");
  }
  return data;
}

