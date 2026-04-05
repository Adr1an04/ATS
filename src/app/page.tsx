import { UploadWorkbench } from "@/components/upload-workbench";
import { getToolingStatus } from "@/lib/ats";

export default async function Home() {
  const tooling = await getToolingStatus();

  return <UploadWorkbench initialTooling={tooling} />;
}
