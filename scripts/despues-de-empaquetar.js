'use strict';
// Pone el icono y el nombre de luchodev en el .exe sin necesitar Windows ni Wine.
const fs = require('node:fs');
const path = require('node:path');
const ResEdit = require('resedit');

exports.default = async function despues(contexto) {
  if (contexto.electronPlatformName !== 'win32') return;
  const exe = path.join(contexto.appOutDir, `${contexto.packager.appInfo.productFilename}.exe`);
  const programa = ResEdit.NtExecutable.from(fs.readFileSync(exe), { ignoreCert: true });
  const recursos = ResEdit.NtExecutableResource.from(programa);
  const icono = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(__dirname, '..', 'build', 'icon.ico')));
  for (const grupo of ResEdit.Resource.IconGroupEntry.fromEntries(recursos.entries)) {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(recursos.entries, grupo.id, grupo.lang, icono.icons.map((i) => i.data));
  }
  const version = contexto.packager.appInfo.version;
  for (const info of ResEdit.Resource.VersionInfo.fromEntries(recursos.entries)) {
    const [mayor, menor, parche] = version.split('.').map(Number);
    info.setFileVersion(mayor, menor, parche, 0, info.lang);
    info.setProductVersion(mayor, menor, parche, 0, info.lang);
    for (const idioma of info.getAllLanguagesForStringValues()) {
      info.setStringValues(idioma, { ProductName: 'luchodev', FileDescription: 'luchodev', CompanyName: 'luchodev', LegalCopyright: 'luchodev', InternalName: 'luchodev', OriginalFilename: 'luchodev.exe' });
    }
    info.outputToResourceEntries(recursos.entries);
  }
  recursos.outputResource(programa);
  fs.writeFileSync(exe, Buffer.from(programa.generate()));
};
