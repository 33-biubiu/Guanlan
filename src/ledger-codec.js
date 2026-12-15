/* Synchronous, dependency-free storage codec. Accepts and returns JSON text,
 * never parses it, touches storage or rewrites the original object.
 * Version 1 uses LZ backreferences in UTF-16 code units. Payload symbols stay
 * below the surrogate range. CRCs detect damage; they are not authentication.
 */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object' && module.exports)module.exports=api;
  if(root)root.LedgerCodec=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const threshold=350*1024;
  const magic='~GLZ1~',suffix='~GLZ~';
  const base=32,escape=0xa000,match=escape+1,minRun=4;
  const maxToken=0xd7ff-base,maxRun=maxToken-match+minRun,windowSize=maxToken+1;
  // Bound allocation on restore even if the length field was fabricated.
  // Larger plain strings pass through rather than creating unreadable frames.
  const maxUnits=64*1024*1024;
  const crcTable=new Uint32Array(256);
  for(let i=0;i<256;i++){
    let v=i;
    for(let bit=0;bit<8;bit++)v=(v>>>1)^((v&1)?0xedb88320:0);
    crcTable[i]=v;
  }
  function checksum(s){
    let crc=-1;
    for(let i=0;i<s.length;i++){
      const c=s.charCodeAt(i);
      crc=(crc>>>8)^crcTable[(crc^c)&255];
      crc=(crc>>>8)^crcTable[(crc^(c>>>8))&255];
    }
    return ((~crc)>>>0).toString(16).padStart(8,'0');
  }
  function inspect(text){
    let bytes=0,latin=true,unpaired=false;
    for(let i=0;i<text.length;i++){
      const c=text.charCodeAt(i);
      if(c>255)latin=false;
      if(c<128)bytes++;
      else if(c<2048)bytes+=2;
      else if(c>=0xd800 && c<=0xdfff){
        const d=text.charCodeAt(i+1);
        if(c<0xdc00 && d>=0xdc00 && d<=0xdfff){bytes+=4;i++;}
        else {unpaired=true;bytes+=3;}
      } else bytes+=3;
    }
    return {bytes,latin,unpaired};
  }
  function fromUnits(units,n){
    const blocks=[];
    for(let i=0;i<n;i+=8192)blocks.push(String.fromCharCode(...units.subarray(i,Math.min(i+8192,n))));
    return blocks.join('');
  }
  function encode(s,limit){
    const seen=new Uint32Array(65536);
    // Flush in blocks so that a highly repetitive input uses little scratch
    // space and a poorly compressing input can be abandoned early.
    const block=new Uint16Array(8192),parts=[];
    let n=0,size=0;
    function emit(code){
      block[n++]=base+code;
      if(n===block.length){
        parts.push(String.fromCharCode(...block));
        size+=n;n=0;
      }
    }
    for(let i=0;i<s.length;){
      if(size+n>=limit)return null;
      const c=s.charCodeAt(i);
      if(i+minRun<=s.length){
        const a=(c<<16)|s.charCodeAt(i+1),b=(s.charCodeAt(i+2)<<16)|s.charCodeAt(i+3);
        const hash=(Math.imul(a,0x9e3779b1)^Math.imul(b,0x85ebca77))>>>16;
        const prev=seen[hash]-1;
        seen[hash]=i+1;
        if(prev>=0 && i-prev<=windowSize){
          let length=0;
          const end=Math.min(maxRun,s.length-i);
          while(length<end && s.charCodeAt(prev+length)===s.charCodeAt(i+length))length++;
          if(length>=minRun){
            emit(match+length-minRun);
            emit(i-prev-1);
            i+=length;
            continue;
          }
        }
      }
      if(c<escape)emit(c);
      else {emit(escape);emit(c>>>8);emit(c&255);}
      i++;
    }
    if(n)parts.push(fromUnits(block,n));
    return parts.join('');
  }
  function requireValid(ok){
    if(!ok)throw new Error('本地压缩账本不完整或校验失败，请保留原数据并核对备份。');
  }
  function decode(payload,length){
    requireValid(length>0 && length<=maxUnits && length<=payload.length*maxRun/2);
    const out=new Uint16Array(length);
    let written=0,i=0;
    function token(max=maxToken){
      const n=payload.charCodeAt(i++)-base;
      requireValid(n>=0 && n<=max);
      return n;
    }
    while(i<payload.length){
      requireValid(written<length);
      const code=token();
      if(code<escape)out[written++]=code;
      else if(code===escape){
        const unit=(token(255)<<8)|token(255);
        requireValid(unit>=escape);
        out[written++]=unit;
      } else {
        const count=code-match+minRun,distance=token()+1;
        requireValid(distance<=written && count<=length-written);
        // Overlapping copies are intentional, e.g. a long run of one symbol.
        for(let j=0;j<count;j++,written++)out[written]=out[written-distance];
      }
    }
    requireValid(written===length);
    return fromUnits(out,length);
  }
  function pack(json){
    if(typeof json!=='string')throw new TypeError('请传入账本 JSON 文本。');
    const info=inspect(json);
    // JSON.stringify escapes lone surrogates. If a caller supplies one
    // literally, encode even a short value to keep the stored text well formed.
    if(!info.unpaired && (info.bytes<=threshold || json.length>maxUnits))return json;
    if(json.length>maxUnits)throw new Error('账本文本过大，且包含不完整的 Unicode 字符。');
    const limit=info.unpaired?Infinity:json.length/(info.latin?2:1);
    const payload=encode(json,limit);
    if(payload===null)return json;
    // Header contains the original UTF-16 length, checksum of original text
    // and a checksum covering both fields and the payload.
    const frame=json.length.toString(36)+'.'+checksum(json)+'.'+payload;
    const result=magic+checksum(frame)+'.'+frame+suffix;
    if(!info.unpaired && (result.length>=limit || inspect(result).bytes>=info.bytes))return json;
    return result;
  }
  function unpack(raw){
    if(raw==null || raw==='')return raw;
    if(typeof raw!=='string')throw new TypeError('本地账本应为文本。');
    if(!raw.startsWith('~') && !raw.endsWith('~'))return raw;
    requireValid(raw.startsWith(magic) && raw.endsWith(suffix));
    const packedCRC=raw.slice(magic.length,magic.length+8);
    const frame=raw.slice(magic.length+9,-suffix.length);
    requireValid(raw[magic.length+8]==='.' && checksum(frame)===packedCRC);
    const header=/^([1-9a-z][0-9a-z]{0,6})\.([0-9a-f]{8})\./.exec(frame);
    requireValid(header);
    const json=decode(frame.slice(header[0].length),parseInt(header[1],36));
    requireValid(checksum(json)===header[2]);
    return json;
  }
  return {pack,unpack};
});
