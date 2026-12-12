type RuntimeEnvironment=Record<string,string|undefined>;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const id=(value?:string)=>uuid.test(value??'')?value!.toLowerCase():'';

export function railwayAdminAccess(env:RuntimeEnvironment){
 const projectId=id(env.RAILWAY_PROJECT_ID),environmentId=id(env.RAILWAY_ENVIRONMENT_ID),appId=id(env.RAILWAY_SERVICE_ID),postgresId=id(env.QX_RAILWAY_POSTGRES_SERVICE_ID);
 const project=projectId?'https://railway.com/project/'+projectId:'';
 const target=(serviceId:string)=>{
  if(!project)return null;
  return project+(serviceId?'/service/'+serviceId:'')+(environmentId?'?environmentId='+environmentId:'');
 };
 return {
  recoveryConfigured:Boolean(env.QX_RESEND_API_KEY?.trim()&&env.QX_AUTH_EMAIL_FROM?.trim()),
  railway:{
   app:target(appId),appService:Boolean(project&&appId),
   database:target(postgresId&&postgresId!==appId?postgresId:''),databaseService:Boolean(project&&postgresId&&postgresId!==appId)
  }
 };
}
export function handleRailwayAdminAccess(request:Request,role:string,env:RuntimeEnvironment,json:(value:unknown,status?:number)=>Response){
 if(role!=='SUPERADMIN')return json({error:'Solo SUPERADMIN puede administrar el acceso y los respaldos.'},403);
 if(request.method!=='GET')return json({error:'Método no permitido.'},405);
 return json(railwayAdminAccess(env));
}
