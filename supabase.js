// Conecta la tienda con Supabase
(() => {
  const BUCKET = 'fotos';
  window.BLOB = `${ZK.url}/storage/v1/object/public/${BUCKET}/`;
  const listo = !ZK.url.includes('TU-PROYECTO');
  if (!listo) return;
  const sb = supabase.createClient(ZK.url, ZK.key);
  const ok = r => { if (r.error) throw r.error; return r.data; };
  const oyentes = [];
  const avisar = () => Promise.all(oyentes.map(f => f()));
  const escuchar = f => { oyentes.push(f); f().catch(() => { document.querySelector('#msg').textContent = 'No se pudo cargar la tienda.'; }); };
  const doc = path => {
    const get = async () => {
      const d = ok(await sb.from('docs').select('data').eq('path', path).maybeSingle());
      return { exists: !!d, data: () => d.data };
    };
    return {
      get,
      set: async data => { ok(await sb.from('docs').upsert({ path, data })); await avisar(); },
      delete: async () => { ok(await sb.from('docs').delete().eq('path', path)); await avisar(); },
      onSnapshot: cb => escuchar(async () => cb(await get()))
    };
  };
  const collection = col => ({
    doc: id => doc(`${col}/${id}`),
    onSnapshot: cb => escuchar(async () => {
      const rows = ok(await sb.from('docs').select('path,data').like('path', `${col}/%`).order('path'));
      cb({ docs: rows.map(r => ({ id: r.path.split('/').pop(), data: () => r.data })) });
    })
  });
  const sesion = sb.auth.getSession().then(r => r.data.session);
  const admin = sesion.then(async s => !!s && (await sb.rpc('is_admin')).data === true);
  const assets = {
    upload: async file => {
      const id = `${crypto.randomUUID()}.${(file.type.split('/')[1] || 'png').replace(/\W/g, '')}`;
      ok(await sb.storage.from(BUCKET).upload(id, file));
      return { id };
    }
  };
  window.claude = { use: async n => ({
    db: { doc, collection },
    assets: (await admin) ? assets : null,
    user: { id: async () => (await sesion)?.user.id || null },
    sample: null
  })[n] };

  // Formulario de ingreso y registro
  async function caja() {
    const box = document.querySelector('#auth'), r = location.hash.slice(1), s = await sesion;
    box.innerHTML = '';
    if (r !== 'admin' && r !== 'cuenta') return;
    if (s) {
      box.innerHTML = '<section class="card"><p></p><button id="salir">Cerrar sesión</button></section>';
      box.querySelector('p').textContent = 'Sesión iniciada: ' + s.user.email;
      box.querySelector('#salir').onclick = async () => { await sb.auth.signOut(); localStorage.removeItem('zkme'); location.reload(); };
      return;
    }
    box.innerHTML = `<section class="card"><h2>Ingresar</h2><label>Mail<input id="mail" type="email" autocomplete="email"></label><label>Contraseña (mínimo 8)<input id="clave" type="password" autocomplete="current-password"></label><button id="entrar">Entrar</button><button id="crear">Crear cuenta</button><p id="aviso" role="status"></p></section>`;
    const datos = () => ({ email: box.querySelector('#mail').value, password: box.querySelector('#clave').value });
    const aviso = t => box.querySelector('#aviso').textContent = t;
    box.querySelector('#entrar').onclick = async () => {
      const { error } = await sb.auth.signInWithPassword(datos());
      if (error) aviso('Mail o contraseña incorrectos, o falta confirmar el mail.'); else location.reload();
    };
    box.querySelector('#crear').onclick = async () => {
      if (datos().password.length < 8) return aviso('La contraseña necesita al menos 8 caracteres.');
      const { error } = await sb.auth.signUp({ ...datos(), options: { emailRedirectTo: location.origin } });
      aviso(error ? 'No se pudo crear la cuenta: ' + error.message : 'Revisá tu mail para confirmar la cuenta.');
    };
  }
  addEventListener('hashchange', caja);
  addEventListener('DOMContentLoaded', caja);
})();
