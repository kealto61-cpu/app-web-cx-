/** The trace and attachment live in the same site namespace. */
export const clinicalFileReviewSchema=`
 create table if not exists qx_clinical_file_review(
  attachment_id uuid not null references case_attachments(id) on delete cascade,
  case_id text not null,
  reviewer_uid text not null,
  reviewer_name text not null,
  accessed_at timestamptz not null default now(),
  confirmed_at timestamptz,
  primary key(attachment_id,reviewer_uid)
 );
 create index if not exists qx_clinical_file_review_case_idx on qx_clinical_file_review(case_id);
`;

export function visibleFileReview(r:any) {
 return r?{name:r.reviewer_name,accessedAt:r.accessed_at,confirmedAt:r.confirmed_at??null}:null;
}
export async function auditFileAccess(sql:any,attachmentId:string,caseId:string,reviewerUid:string,reviewerName:string){
 await sql.unsafe(`insert into qx_clinical_file_review(attachment_id,case_id,reviewer_uid,reviewer_name)
 values($1::uuid,$2,$3,$4) on conflict(attachment_id,reviewer_uid) do nothing`,[attachmentId,caseId,reviewerUid,reviewerName]);
}
export async function confirmFileReview(sql:any,attachmentId:string,caseId:string,reviewerUid:string){
 const args=[attachmentId,caseId,reviewerUid];
 const [changed]=await sql.unsafe(`update qx_clinical_file_review set confirmed_at=now()
 where attachment_id=$1::uuid and case_id=$2 and reviewer_uid=$3 and confirmed_at is null
 returning reviewer_name,accessed_at,confirmed_at`,args);
 if(changed)return {review:visibleFileReview(changed),fresh:true};
 const [previous]=await sql.unsafe(`select reviewer_name,accessed_at,confirmed_at from qx_clinical_file_review
 where attachment_id=$1::uuid and case_id=$2 and reviewer_uid=$3`,args);
 return {review:visibleFileReview(previous),fresh:false};
}
export async function enrichClinicalFileReviews(sql:any,cases:any[]){
 if(!cases.length)return cases;
 const trace=await sql.unsafe(`select case_id,reviewer_name,downloaded,confirmed,last_access,last_confirmation from
 (select grouped.*,row_number() over(partition by case_id order by last_confirmation desc nulls last,last_access desc,reviewer_name) as n
 from (select case_id,reviewer_uid,reviewer_name,count(*)::int downloaded,count(confirmed_at)::int confirmed,
  max(accessed_at) last_access,max(confirmed_at) last_confirmation from qx_clinical_file_review
  where case_id=any($1::text[]) group by case_id,reviewer_uid,reviewer_name) grouped) ranked
 where n<=5 order by case_id,n`,[cases.map(x=>x.id)]);
 const byCase=new Map<string,any[]>();
 for(const r of trace){
  const reviews=byCase.get(r.case_id)||[];
  reviews.push({name:r.reviewer_name,downloaded:Number(r.downloaded),confirmed:Number(r.confirmed),
   accessedAt:r.last_access,confirmedAt:r.last_confirmation??null});
  byCase.set(r.case_id,reviews);
 }
 return cases.map(r=>({...r,docReviews:byCase.get(r.id)||[]}));
}
