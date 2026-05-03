import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_KEY || "";

if (!supabaseUrl || !supabaseKey) {
  console.warn(
    "Supabase credentials not configured. Database features will be disabled.",
  );
}

export const supabase =
  supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

export async function getRecommendationHistory(limit: number = 100) {
  if (!supabase) return [];

  try {
    const { data, error } = await supabase
      .from("recommendations")
      .select("*")
      .order("timestamp", { ascending: false })
      .limit(limit);

    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error("Error fetching recommendation history:", error);
    return [];
  }
}

export async function getRecentRecommendations(days: number = 7) {
  if (!supabase) return [];

  try {
    const dateThreshold = new Date(
      Date.now() - days * 24 * 60 * 60 * 1000,
    ).toISOString();

    const { data, error } = await supabase
      .from("recommendations")
      .select("*")
      .gte("timestamp", dateThreshold)
      .order("timestamp", { ascending: false });

    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error("Error fetching recent recommendations:", error);
    return [];
  }
}

export async function getPortfolioHistory(limit: number = 50) {
  if (!supabase) return [];

  try {
    const { data, error } = await supabase
      .from("portfolio_snapshots")
      .select("*")
      .order("timestamp", { ascending: false })
      .limit(limit);

    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error("Error fetching portfolio history:", error);
    return [];
  }
}

export async function getPriceHistory(symbol: string, limit: number = 100) {
  if (!supabase) return [];

  try {
    const { data, error } = await supabase
      .from("price_history")
      .select("*")
      .eq("symbol", symbol)
      .order("timestamp", { ascending: false })
      .limit(limit);

    if (error) throw error;
    return data || [];
  } catch (error) {
    console.error("Error fetching price history:", error);
    return [];
  }
}

export async function subscribeToRecommendations(
  callback: (payload: Record<string, unknown>) => void,
) {
  if (!supabase) return null;

  const channel = supabase
    .channel("recommendations_changes")
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "recommendations",
      },
      callback,
    )
    .subscribe();

  return channel;
}
