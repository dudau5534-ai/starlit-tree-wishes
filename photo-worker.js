import { preparePhoto } from "./photo-resize.mjs";

self.onmessage = async ({data}) => {
  try {
    postMessage(await preparePhoto(data.file, data.previewOnly));
  } catch {
    postMessage({error:true});
  }
};
