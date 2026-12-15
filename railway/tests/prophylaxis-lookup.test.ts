import {expect,test} from 'bun:test';
import vm from 'node:vm';
import {programmingIntakePage} from '../intake-page';
const raw=await Bun.file(new URL('../public/index.html',import.meta.url)).text();
const html=programmingIntakePage(raw);
test('consulta visible dentro de Profilaxis y gestión administrativa independiente',()=>{
 const view=html.split('id="view-profilaxis">')[1].split('</section>')[0];
 expect(view).toContain('<div id="qxProfReadPanel" class="panel">');
 expect(view).toContain('Procedimiento o CUPS');
 expect(view).toContain('id="profSearchBtn">Buscar protocolo');
 expect(view).not.toContain('profMetrics');
 expect(html).toContain('$("profSearchForm")?.addEventListener("submit"');
 expect(html).toContain('$("profEditCatalog").hidden=!isSuperAdmin();');
});
test('el buscador envía el procedimiento y la especialidad y muestra el protocolo hallado',async()=>{
 const controls:any={
  profSearch:{value:'Reparación ficticia'},profSpecialty:{value:'Cirugía',replaceChildren(){this.value='';}},
  profCatalog:{innerHTML:'',replaceChildren(){this.innerHTML='';}},profCatalogStatus:{textContent:''}
 };
 let request='';
 const context=vm.createContext({$:id=>controls[id],state:{sessionToken:'simulado'},esc:String,sameActionSession:()=>true,appAlert:()=>{},Option:function(){},
  api:async path=>{request=path;return {specialties:['Cirugía'],rows:[{procedimiento:'Reparación ficticia',cups:'011111',especialidad:'Cirugía',fuente:'Documento simulado'}]}}});
 const start=html.indexOf('let profilaxisCatalogReadId');
 const script=html.slice(start,html.indexOf('const careSearchState',start));
 await vm.runInContext(script+'\nsearchProfilaxisCatalog()',context);
 const params=new URL(request,'http://test').searchParams;
 expect(params.get('q')).toBe('Reparación ficticia');
 expect(params.get('especialidad')).toBe('Cirugía');
 expect(controls.profCatalog.innerHTML).toContain('Reparación ficticia');
 expect(controls.profCatalogStatus.textContent).toContain('1 resultado');
});
