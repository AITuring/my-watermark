import React from "react";
import type { CitySummary, RegionFilter } from "../types";

interface CityRailProps {
    region: RegionFilter;
    selectedCity: string;
    domesticCities: CitySummary[];
    overseasCities: CitySummary[];
    onSelectRegion: (region: RegionFilter) => void;
    onSelectCity: (city: string, nextRegion?: RegionFilter) => void;
}

const FEATURED_DOMESTIC = ["北京", "上海", "广州", "深圳", "杭州", "苏州", "南京", "成都", "西安"];
const FEATURED_OVERSEAS = ["东京", "巴黎", "伦敦", "纽约", "柏林", "大阪", "京都·奈良", "新加坡"];

const CityRail: React.FC<CityRailProps> = ({
    region,
    selectedCity,
    domesticCities,
    overseasCities,
    onSelectRegion,
    onSelectCity,
}) => {
    const domesticMap = new Map(domesticCities.map((c) => [c.city, c]));
    const overseasMap = new Map(overseasCities.map((c) => [c.city, c]));

    const pickFeatured = (order: string[], sourceMap: Map<string, CitySummary>, fallback: CitySummary[], limit: number) => {
        const picked: CitySummary[] = [];
        for (const name of order) {
            const found = sourceMap.get(name);
            if (found) picked.push(found);
            if (picked.length >= limit) break;
        }
        if (picked.length < limit) {
            for (const item of fallback) {
                if (!picked.some((p) => p.city === item.city)) picked.push(item);
                if (picked.length >= limit) break;
            }
        }
        return picked;
    };

    const pillCities =
        region === "domestic"
            ? pickFeatured(FEATURED_DOMESTIC, domesticMap, domesticCities, 8)
            : region === "overseas"
              ? pickFeatured(FEATURED_OVERSEAS, overseasMap, overseasCities, 8)
              : [
                    ...pickFeatured(FEATURED_DOMESTIC, domesticMap, domesticCities, 4),
                    ...pickFeatured(FEATURED_OVERSEAS, overseasMap, overseasCities, 4),
                ];

    const selectedInPills = !selectedCity || pillCities.some((item) => item.city === selectedCity);
    const extraSelectedCity = !selectedInPills
        ? [...domesticCities, ...overseasCities].find((item) => item.city === selectedCity) || null
        : null;

    return (
        <section className="ex-location-bar" aria-label="区域与城市筛选">
            <div className="ex-region-inline" role="group" aria-label="区域切换">
                {(
                    [
                        { key: "domestic", label: "国内" },
                        { key: "overseas", label: "海外" },
                        { key: "all", label: "全球" },
                    ] as const
                ).map((item) => (
                    <button
                        key={item.key}
                        type="button"
                        className="ex-region-link"
                        aria-pressed={region === item.key}
                        onClick={() => onSelectRegion(item.key)}
                    >
                        {item.label}
                    </button>
                ))}
            </div>

            <span className="ex-location-divider" aria-hidden="true" />

            <div className="ex-city-pills">
                <button
                    type="button"
                    className="ex-city-pill"
                    aria-pressed={selectedCity === ""}
                    onClick={() => onSelectCity("")}
                >
                    全部
                </button>
                {pillCities.map((item) => (
                    <button
                        key={`${item.region}-${item.city}`}
                        type="button"
                        className="ex-city-pill"
                        aria-pressed={selectedCity === item.city}
                        onClick={() => onSelectCity(item.city)}
                    >
                        {item.city}
                    </button>
                ))}
                {extraSelectedCity ? (
                    <button
                        type="button"
                        className="ex-city-pill"
                        aria-pressed={true}
                        onClick={() => onSelectCity(extraSelectedCity.city)}
                    >
                        {extraSelectedCity.city}
                    </button>
                ) : null}
            </div>

            <label className="ex-city-more">
                <select
                    aria-label="选择更多城市"
                    value={selectedCity}
                    onChange={(event) => {
                        const value = event.target.value;
                        if (!value) {
                            onSelectCity("");
                            return;
                        }
                        const isOverseas = overseasCities.some((c) => c.city === value);
                        const isDomestic = domesticCities.some((c) => c.city === value);
                        if (region === "domestic" && isOverseas) {
                            onSelectCity(value, "overseas");
                        } else if (region === "overseas" && isDomestic) {
                            onSelectCity(value, "domestic");
                        } else {
                            onSelectCity(value);
                        }
                    }}
                >
                    <option value="">更多城市…</option>
                    {domesticCities.length ? (
                        <optgroup label={`国内（${domesticCities.length} 城）`}>
                            {domesticCities.map((item) => (
                                <option key={`opt-d-${item.city}`} value={item.city}>
                                    {item.city}（{item.totalCount}）
                                </option>
                            ))}
                        </optgroup>
                    ) : null}
                    {overseasCities.length ? (
                        <optgroup label={`海外（${overseasCities.length} 城）`}>
                            {overseasCities.map((item) => (
                                <option key={`opt-o-${item.city}`} value={item.city}>
                                    {item.city}{item.area ? ` · ${item.area}` : ""}（{item.totalCount}）
                                </option>
                            ))}
                        </optgroup>
                    ) : null}
                </select>
            </label>
        </section>
    );
};

export default CityRail;
