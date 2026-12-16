const {test} = require("bun:test");
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const vm = require("node:vm");

const read = path => readFileSync(join(__dirname, "..", path), "utf8");
const source = read("public/nursing-notes.js");
const index = read("public/index.html");
const template = index.match(/<textarea id="qxNursingTemplate"[^>]*>([^<]+)<\/textarea>/)[1];
function fixture(clipboard, request = async () => ({canCreate:false, templates:[]})) {
  const elements = new Map();
  for (const suffix of ["Open", "Dialog", "Template", "Copy", "Status", "Select", "Manage", "Form", "Save", "SaveStatus", "TitleInput", "TextInput"]) {
    const node = {
      open: false, textContent: "", listeners: {}, value: template,
      addEventListener(event, listener) { this.listeners[event] = listener; },
      showModal() { this.open = true; },
      focus() { this.focused = true; },
      select() { this.selected = true; },
      replaceChildren(...children) { this.children = children; },
      reset() {}
    };
    elements.set("qxNursing" + suffix, node);
  }
  vm.runInNewContext(source, {document:{getElementById: id => elements.get(id), createElement: () => ({})}, navigator:{clipboard}, api:request});
  return Object.fromEntries([...elements].map(([id, element]) => [id.slice("qxNursing".length), element]));
}

test("el tablero Operativo contiene un botón accesible y una plantilla vacía de solo lectura", () => {
  const board = index.match(/id="view-operativo">([\s\S]*?)<\/section>/)[1];
  assert.match(board, /aria-label="Notas de enfermería" aria-haspopup="dialog" aria-controls="qxNursingDialog"/);
  assert.match(index, /<textarea id="qxNursingTemplate"[^>]* readonly /);
  assert.match(index, /<form method="dialog">/);
  assert.match(template, /HH:mm, 24 h/);
  assert.equal((template.match(/\[ \]/g) || []).length, 8);
  for (const type of ["js", "css"]) assert(read("server.ts").includes("'/nursing-notes." + type + "'"));
});

test("al abrir y copiar se coloca únicamente la plantilla en el portapapeles", async () => {
  let written = "";
  const view = fixture({async writeText(value) { written = value; }});
  await view.Open.listeners.click();
  assert(view.Dialog.open && view.Copy.focused);
  await view.Copy.listeners.click();
  assert.equal(written, template);
  assert.equal(view.Status.textContent, "Plantilla copiada.");
});

test("si el navegador bloquea el portapapeles queda seleccionada para copiar manualmente", async () => {
  const view = fixture();
  await view.Open.listeners.click();
  await view.Copy.listeners.click();
  assert(view.Template.focused && view.Template.selected);
  assert.match(view.Status.textContent, /Usa Copiar/);
});

test("Coordinación agrega título y texto; enfermería solo selecciona y copia", async () => {
  const note = {id:'1',title:'Entrega de turno',text:'Entrega: [ ]'};
  const calls = [];
  const viewer = fixture({async writeText(s) { calls.push(s); }}, async () => ({canCreate:false,templates:[note]}));
  await viewer.Open.listeners.click();
  assert(viewer.Manage.hidden);
  viewer.Select.value = note.id;
  viewer.Select.listeners.change();
  await viewer.Copy.listeners.click();
  assert.deepEqual(calls,[note.text]);

  const editor = fixture(null,async (url,opts) => {
    assert.equal(url,'/api/nursing-note-templates');
    if(!opts) return {canCreate:true, templates:[]};
    assert.equal(opts.method,'POST');
    assert.deepEqual(JSON.parse(opts.body),{title:note.title,text:note.text});
    return {template:note};
  });
  await editor.Open.listeners.click();
  assert(!editor.Manage.hidden);
  editor.TitleInput.value = note.title;
  editor.TextInput.value = note.text;
  await editor.Form.listeners.submit({preventDefault() {}});
  assert.equal(editor.Select.value,note.id);
  assert.equal(editor.Template.value,note.text);
  assert.equal(editor.SaveStatus.textContent,'Plantilla guardada.');
});
