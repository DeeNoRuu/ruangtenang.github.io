(function () {
  "use strict";

  const base = document.currentScript.src;
  const fields = [
    { key: "nama", label: "Nama tampil", max: 160, required: true },
    { key: "spesialisasi", label: "Spesialisasi", max: 160 },
    { key: "pendidikan", label: "Pendidikan", max: 240 },
    { key: "pengalaman", label: "Pengalaman", max: 160 },
    { key: "menangani", label: "Menangani", max: 320 },
    { key: "jadwal_praktik", label: "Jadwal praktik", max: 160 },
    { key: "bahasa", label: "Bahasa", max: 160 },
    { key: "sesi", label: "Sesi", max: 160 },
    { key: "ringkasan", label: "Ringkasan profil", max: 320, multiline: true },
    { key: "foto_url", label: "Tautan foto profil (HTTPS)", max: 1000, type: "url" }
  ];

  function httpsPhoto(value) {
    if (typeof value !== "string" || !/^https:\/\//i.test(value)) return "";
    try {
      const url = new URL(value);
      return url.hostname && !url.username && !url.password ? url.href : "";
    } catch {
      return "";
    }
  }

  function applyPhoto(img, fallback, data) {
    const defaultPhoto = /^[1-9]\.webp$/.test(data.foto_awal)
      ? new URL(`assets/konsultan/${data.foto_awal}`, base).href
      : "";
    const photo = httpsPhoto(data.foto_url) || defaultPhoto;
    img.onerror = null;
    if (!photo) {
      img.hidden = true;
      fallback.hidden = false;
      img.removeAttribute("src");
      return;
    }
    img.onerror = () => {
      if (defaultPhoto && img.src !== defaultPhoto) {
        img.src = defaultPhoto;
      } else {
        img.hidden = true;
        fallback.hidden = false;
      }
    };
    img.hidden = false;
    fallback.hidden = true;
    if (img.src !== photo) img.src = photo;
    else if (img.complete && !img.naturalWidth) img.onerror();
  }

  window.RuangTenangProfil = { fields, httpsPhoto, applyPhoto };
})();
