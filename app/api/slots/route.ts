import { supabase} from "@/lib/supabase";

export async function GET(){
    const { data, error } = await supabase.from("slots").select("*");
    if (error) {
        console.error("Error fetching slots:", error);
        return Response.json({ error: "Error fetching slots" }, { status: 500 });
    }
    return Response.json(data, { status: 200 });
}