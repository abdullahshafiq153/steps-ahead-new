import { createUploadthing, type FileRouter } from "uploadthing/next";

const f = createUploadthing();

export const ourFileRouter = {
  knowledgeUploader: f({ 
    pdf: { maxFileSize: "32MB" }, 
    text: { maxFileSize: "16MB" } 
  })
    .onUploadComplete(async ({ metadata, file }) => {
      console.log("Upload complete for url:", file.url);
      return { uploadedBy: "Admin" };
    }),
} satisfies FileRouter;

export type OurFileRouter = typeof ourFileRouter;