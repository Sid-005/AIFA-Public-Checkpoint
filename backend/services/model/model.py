import torch
import torch.nn as nn
import torch.nn.functional as F


class SelfAttentionLayer(nn.Module):
    def __init__(self, hidden_size, num_heads):
        super(SelfAttentionLayer, self).__init__()
        assert hidden_size % num_heads == 0, "Hidden size must be divisible by the number of heads."
        self.hidden_size = hidden_size
        self.num_heads = num_heads
        self.head_dim = hidden_size // num_heads

        self.fc_q = nn.Linear(hidden_size, hidden_size)
        self.fc_k = nn.Linear(hidden_size, hidden_size)
        self.fc_v = nn.Linear(hidden_size, hidden_size)

        self.fc_o = nn.Linear(hidden_size, hidden_size)

    def forward(self, query, key, value, mask=None):
        batch_size = query.shape[0]

        Q = self.fc_q(query)                                      
        K = self.fc_k(key)                                        
        V = self.fc_v(value)                                      

        Q = Q.view(batch_size, -1, self.num_heads, self.head_dim).permute(0, 2, 1, 3)
        K = K.view(batch_size, -1, self.num_heads, self.head_dim).permute(0, 2, 1, 3)
        V = V.view(batch_size, -1, self.num_heads, self.head_dim).permute(0, 2, 1, 3)

        energy = torch.matmul(Q, K.permute(0, 1, 3, 2)) / torch.sqrt(torch.tensor(self.head_dim).float())
        if mask is not None:
            energy = energy.masked_fill(mask == 0, float("-1e20"))

        attention = F.softmax(energy, dim=-1)
        output = torch.matmul(attention, V)
        output = output.permute(0, 2, 1, 3).contiguous().view(batch_size, -1, self.hidden_size)
        output = self.fc_o(output)
        return output


class PositionwiseFeedforward(nn.Module):
    def __init__(self, hidden_size, ff_hidden_size):
        super(PositionwiseFeedforward, self).__init__()
        self.fc1 = nn.Linear(hidden_size, ff_hidden_size)
        self.fc2 = nn.Linear(ff_hidden_size, hidden_size)

    def forward(self, x):
        x = F.relu(self.fc1(x))
        x = self.fc2(x)
        return x


class FeatExtractor(nn.Module):
    def __init__(self, input_size, hidden_size, num_feat_att_layers, num_heads, days, dropout=0.1):
        super(FeatExtractor, self).__init__()
        self.input_size = input_size
        self.hidden_size = hidden_size
        self.num_feat_att_layers = num_feat_att_layers
        self.num_heads = num_heads
        self.days = days

        self.embedding = nn.Linear(input_size, hidden_size)
        self.positional_encoding = nn.Parameter(torch.randn(1, days, hidden_size))
        self.attention_layers = nn.ModuleList(
            [SelfAttentionLayer(hidden_size, num_heads) for _ in range(num_feat_att_layers)]
        )
        self.feedforward_layers = nn.ModuleList(
            [PositionwiseFeedforward(hidden_size, hidden_size * 4) for _ in range(num_feat_att_layers)]
        )
        self.dropout = nn.Dropout(dropout)

    def forward(self, x):
        embedded = self.embedding(x)
        embedded += self.positional_encoding[:, :x.size(1), :]

        for i in range(self.num_feat_att_layers):
            attention_output = self.attention_layers[i](embedded, embedded, embedded)
            embedded = embedded + self.dropout(attention_output)
            feedforward_output = self.feedforward_layers[i](embedded)
            embedded = embedded + self.dropout(feedforward_output)
        return embedded


class TransformerStockPrediction(nn.Module):
    def __init__(self, input_size, num_class, hidden_size, num_feat_att_layers, num_pre_att_layers, num_heads, days, dropout=0.1):
        super(TransformerStockPrediction, self).__init__()
        self.input_size = input_size
        self.hidden_size = hidden_size
        self.num_feat_att_layers = num_feat_att_layers
        self.num_pre_att_layers = num_pre_att_layers
        self.num_heads = num_heads
        self.days = days

        self.feature_extractor = FeatExtractor(input_size, hidden_size, num_feat_att_layers, num_heads, days, dropout)
        self.attention_layers = nn.ModuleList(
            [SelfAttentionLayer(hidden_size, num_heads) for _ in range(num_pre_att_layers)]
        )
        self.feedforward_layers = nn.ModuleList(
            [PositionwiseFeedforward(hidden_size, hidden_size * 4) for _ in range(num_pre_att_layers)]
        )
        self.fc = nn.Linear(hidden_size, num_class)

                                  
        self.pretrain_task = ''
        self.pretrain_outlayers = nn.ModuleDict({})
        self.finetune = False

        self.dropout = nn.Dropout(dropout)

    def forward(self, x):
                                                      
        embedded = self.feature_extractor(x)
        for i in range(self.num_pre_att_layers):
            attention_output = self.attention_layers[i](embedded, embedded, embedded)
            embedded = embedded + self.dropout(attention_output)
            feedforward_output = self.feedforward_layers[i](embedded)
            embedded = embedded + self.dropout(feedforward_output)

        pooled = torch.mean(embedded, dim=1)
        if self.pretrain_task == '':
            output = self.fc(pooled)
        else:
            output = self.pretrain_outlayers[self.pretrain_task](pooled)
        return output

    def add_outlayer(self, name, num_class, device):
        if name not in self.pretrain_outlayers:
            self.pretrain_outlayers[name] = nn.Linear(self.hidden_size, num_class).to(device)
        else:
            print(f"Output layer '{name}' already exists.")

    def change_finetune_mode(self, mode, freezing='embedding'):
        self.finetune = mode
        if mode:
            if freezing == 'all':
                for param in self.feature_extractor.parameters():
                    param.requires_grad = False
            elif freezing == 'embedding':
                for param in self.feature_extractor.embedding.parameters():
                    param.requires_grad = False
            elif freezing == 'embedding_attention':
                for param in self.feature_extractor.embedding.parameters():
                    param.requires_grad = False
                for param in self.feature_extractor.attention_layers.parameters():
                    param.requires_grad = False
        else:
            for param in self.feature_extractor.parameters():
                param.requires_grad = True

    def save_model(self, file_path):
        torch.save(self.state_dict(), file_path)

    def load_model(self, file_path):
        self.load_state_dict(torch.load(file_path))


from dataclasses import dataclass
from typing import Optional, List

try:
    import pandas as pd
    import numpy as np
except Exception:
    pd = None
    np = None


@dataclass
class RulesConfig:
    atr_window: int = 14
    top_n: int = 5
    k_tp: float = 2.5
    k_sl: float = 1.0
    execution: str = "next_open"                                  
    min_atr: Optional[float] = None                                                      
    min_dollar_vol: Optional[float] = None
    universe: Optional[List[str]] = None
    drop_na_atr: bool = True
    allow_same_ticker_reentry_days: int = 0


def _true_range(high, low, prev_close):
    a = high - low
    b = (high - prev_close).abs()
    c = (low - prev_close).abs()
    return pd.concat([a, b, c], axis=1).max(axis=1)


def _compute_atr(prices: "pd.DataFrame", window: int):
    df = prices.sort_values(["ticker", "date"]).copy()
    df["prev_close"] = df.groupby("ticker")["close"].shift(1)
    df["tr"] = _true_range(df["high"], df["low"], df["prev_close"])
    df["atr"] = df.groupby("ticker")["tr"].rolling(window, min_periods=window).mean().reset_index(level=0, drop=True)
    return df.drop(columns=["prev_close", "tr"])


def _avg_dollar_volume(prices: "pd.DataFrame", window: int):
    adv = prices["close"] * prices["volume"]
    return adv.groupby(prices["ticker"]).rolling(window, min_periods=window).mean().reset_index(level=0, drop=True)


class ATRRulesEngine:
    """
    Use after you’ve produced daily selection scores from the model.

    prices: DataFrame with columns ["date","ticker","open","high","low","close","volume"]
    scores: DataFrame with columns ["date","ticker","score"] (higher = better)
    returns: DataFrame with ["signal_date","entry_date","ticker","score","atr","entry","take_profit","cut_loss"]
    """

    def __init__(self, cfg: RulesConfig = RulesConfig()):
        self.cfg = cfg

    def generate_orders(self, prices: "pd.DataFrame", scores: "pd.DataFrame") -> "pd.DataFrame":
        if pd is None:
            raise ImportError("pandas is required for ATRRulesEngine. Please `pip install pandas numpy`.")

        req_p = {"date","ticker","open","high","low","close","volume"}
        req_s = {"date","ticker","score"}
        if not req_p.issubset(prices.columns):
            raise ValueError(f"prices missing columns: {req_p - set(prices.columns)}")
        if not req_s.issubset(scores.columns):
            raise ValueError(f"scores missing columns: {req_s - set(scores.columns)}")

                            
        p = prices.copy()
        s = scores.copy()
        p["date"] = pd.to_datetime(p["date"])
        s["date"] = pd.to_datetime(s["date"])
        if self.cfg.universe is not None:
            p = p[p["ticker"].isin(self.cfg.universe)]
            s = s[s["ticker"].isin(self.cfg.universe)]

             
        p = _compute_atr(p, self.cfg.atr_window)

                          
        if self.cfg.min_dollar_vol is not None:
            p = p.sort_values(["ticker","date"])
            p["adv"] = _avg_dollar_volume(p, self.cfg.atr_window)

        merged = s.merge(p[["date","ticker","atr"] + (["adv"] if "adv" in p.columns else [])],
                         on=["date","ticker"], how="left")

        if self.cfg.drop_na_atr:
            merged = merged.dropna(subset=["atr"])
        if self.cfg.min_dollar_vol is not None and "adv" in merged.columns:
            merged = merged[merged["adv"].fillna(0) >= self.cfg.min_dollar_vol]

                       
        merged["rank"] = merged.groupby("date")["score"].rank(ascending=False, method="first")
        candidates = merged[merged["rank"] <= self.cfg.top_n].copy()

                                   
        if self.cfg.allow_same_ticker_reentry_days > 0:
            candidates = candidates.sort_values(["ticker","date"])
            last = {}
            keep = []
            for idx, r in candidates.iterrows():
                tkr, d = r["ticker"], r["date"]
                ok = True
                if tkr in last and (d - last[tkr]).days <= self.cfg.allow_same_ticker_reentry_days:
                    ok = False
                if ok:
                    keep.append(idx); last[tkr] = d
            candidates = candidates.loc[keep]

                                              
        p_sorted = p.sort_values(["ticker","date"]).copy()
        p_sorted["next_date"] = p_sorted.groupby("ticker")["date"].shift(-1)
        candidates = candidates.merge(p_sorted[["ticker","date","next_date"]], on=["ticker","date"], how="left")
        candidates = candidates.dropna(subset=["next_date"])

        exec_col = {"next_open": "open", "close": "close"}[self.cfg.execution]
        entry_ref = p_sorted.copy()
        entry_ref = entry_ref[["ticker","date", exec_col, "atr"]].rename(
            columns={"date":"next_date", exec_col:"entry_ref_price", "atr":"atr_next"}
        )

        orders = candidates.merge(entry_ref, on=["ticker","next_date"], how="left")

        atr = orders["atr"].values
        if self.cfg.min_atr is not None:
            atr = np.maximum(atr, self.cfg.min_atr)
        entry = orders["entry_ref_price"].values

        tp = entry + self.cfg.k_tp * atr
        sl = entry - self.cfg.k_sl * atr

        out = pd.DataFrame({
            "signal_date": orders["date"].values,
            "entry_date":  orders["next_date"].values,
            "ticker":      orders["ticker"].values,
            "score":       orders["score"].values,
            "atr":         atr,
            "entry":       entry,
            "take_profit": tp,
            "cut_loss":    sl,
        })
        return out.sort_values(["entry_date","ticker"]).reset_index(drop=True)

    @staticmethod
    def logits_to_scores_df(logits: torch.Tensor, dates, tickers, column_name: str = "score") -> "pd.DataFrame":
        """
        Helper to convert a batch of model outputs to a scores DataFrame.

        logits: (batch, num_class) or (batch,) tensor with higher = better for 'long'
        dates:  list/array-like (length = batch) of trading dates (str or datetime)
        tickers:list/array-like (length = batch) of tickers
        """
        if pd is None:
            raise ImportError("pandas is required for ATRRulesEngine.logits_to_scores_df.")
        if logits.dim() == 2 and logits.size(1) == 1:
            logits = logits.squeeze(1)
        elif logits.dim() == 2 and logits.size(1) > 1:
            logits = logits[:, -1]
        elif logits.dim() != 1:
            raise ValueError("Unsupported logits shape; expected (B,) or (B,num_class).")

        return pd.DataFrame({"date": list(dates), "ticker": list(tickers), column_name: logits.detach().cpu().numpy()})

