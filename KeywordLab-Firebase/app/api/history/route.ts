import { NextRequest, NextResponse } from 'next/server';
import { getAccess } from '@/lib/firebase/access';
import { db } from '@/lib/firebase/admin';
const KST_DATE = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const runtime='nodejs';
export async function GET(req:NextRequest) {
  const user=await getAccess(req);if(!user)return NextResponse.json({error:'로그인 및 이용 승인이 필요합니다.'},{status:401});
  try {
    const base=db().collection('users').doc(user.uid);
    const before=new URL(req.url).searchParams.get('before')||'';
    if(before&&(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}/.test(before)||before.length>40))
      return NextResponse.json({error:'잘못된 기록 조회 기준'},{status:400});
    let query=base.collection('history').orderBy('created_at','desc');
    if(before)query=query.startAfter(before);
    const [rows,usage]=await Promise.all([query.limit(101).get(),base.collection('daily_usage').doc(KST_DATE()).get()]);
    const docs=rows.docs.slice(0,100);
    const history=docs.map(doc=>({id:doc.id,...doc.data()}));
    const hasMore=rows.docs.length>100;
    const nextCursor=hasMore&&docs.length?String(docs[docs.length-1].data().created_at||''):null;
    return NextResponse.json({history,hasMore,nextCursor,used:usage.data()?.used||0,limit:user.isAdmin?null:15,isAdmin:user.isAdmin,email:user.email},{headers:{'Cache-Control':'private, no-store'}});
  }catch{return NextResponse.json({error:'검색 이력을 읽지 못했습니다.'},{status:500});}
}
export async function DELETE(req:NextRequest){
  const user=await getAccess(req);if(!user)return NextResponse.json({error:'로그인 및 이용 승인이 필요합니다.'},{status:401});
  const base=db().collection('users').doc(user.uid).collection('history');
  const id=new URL(req.url).searchParams.get('id');
  try {
    if(id){if(!/^[a-zA-Z0-9_-]{1,150}$/.test(id))return NextResponse.json({error:'잘못된 ID'},{status:400});await base.doc(id).delete();}
    else {const rows=await base.limit(100).get();const batch=db().batch();rows.docs.forEach(d=>batch.delete(d.ref));await batch.commit();}
    return NextResponse.json({ok:true});
  }catch{return NextResponse.json({error:'삭제 실패'},{status:500});}
}
