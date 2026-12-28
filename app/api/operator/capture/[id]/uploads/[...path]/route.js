import { operatorRoute } from "../../../../../../../lib/operator";
import { receiveUpload } from "../../../../../../../lib/operator-capture";
import { runOf } from "../../../../../../../lib/operator-leases";

export const dynamic = "force-dynamic";

// Takes one granted image where there is no Blob store (a local server). With
// one the client uploads to the store itself and this answers 404.
export const PUT = operatorRoute(async (request, { params }) => {
  const { id, path } = await params;
  return receiveUpload({ id, run: runOf(request), path: path.join("/"), request });
});
