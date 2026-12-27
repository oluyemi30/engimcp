// Reads STEP, IGES and BREP files away from the page, so that a large file does not freeze it and can be stopped.
importScripts("/occt/occt-import-js.js");
onmessage = async ({ data: { method, data, options } }) => {
  try {
    const occt = await occtimportjs({ locateFile: (name) => `/occt/${name}` }), got = occt[method](new Uint8Array(data), options), moved = [];
    const meshes = (got.success ? got.meshes : []).map((m) => {
      const position = Float32Array.from(m.attributes.position.array), index = Uint32Array.from(m.index.array); moved.push(position.buffer, index.buffer);
      return { name: m.name, color: m.color, brep_faces: m.brep_faces, attributes: { position: { array: position } }, index: { array: index } };
    });
    postMessage({ success: Boolean(got.success), meshes }, moved);
  } catch { postMessage({ failed: true }); }
};
