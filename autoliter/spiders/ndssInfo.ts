import { requestUrl } from "obsidian";
import type { PaperInfo } from "autoliter/types";
import { withTimeout, PublicError, errorMessage, decodeEntities } from "./response";

export function isNdssUrl(value: string): boolean {
	try {
		const url = new URL(value);
		return url.protocol === "https:" && ["ndss-symposium.org", "www.ndss-symposium.org"].includes(url.hostname)
			&& !url.username && !url.password && !url.port
			&& /^\/ndss-paper\/[\w-]+\/?$/.test(url.pathname);
	} catch {
		return false;
	}
}

function plainText(html: string): string {
	return decodeEntities(html.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
}

export default class NdssInfo {
	async getInfo(url: string): Promise<PaperInfo> {
		if (!isNdssUrl(url)) throw new PublicError("Use an HTTPS NDSS paper URL");
		try {
			const response = await withTimeout(requestUrl({ url, throw: false }), "NDSS");
			if (response.status !== 200) throw new PublicError(`NDSS HTTP ${response.status}`);
			return this.extractInfo(response.text, url);
		} catch (error: unknown) {
			throw new PublicError(`NDSS lookup failed: ${errorMessage(error)}`);
		}
	}

	extractInfo(html: string, url: string): PaperInfo {
		const title = plainText(html.match(/<h1\b[^>]*\bentry-title\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || "");
		const article = html.match(/<article\b([^>]*\btype-ndss-paper\b[^>]*)>([\s\S]*?)<\/article>/i);
		if (!title || !article) throw new PublicError("NDSS page has no paper metadata");

		const authorHtml = article[2].match(/<div\b[^>]*\bpaper-data\b[^>]*>\s*(?:<p\b[^>]*>\s*)?<strong\b[^>]*>([\s\S]*?)<\/strong>/i)?.[1] || "";
		const author = plainText(authorHtml).replace(/\s*\((?:[^()]|\([^()]*\))*\)/g, "")
			.split(/[,;]\s*/).map((name) => name.trim()).filter(Boolean).join(" and ");
		const pdfLink = article[2].match(/<a\b([^>]*\bpdf-button\b[^>]*)>/i)?.[1];
		const href = pdfLink?.match(/\bhref\s*=\s*(["'])(.*?)\1/i)?.[2];
		const pdf = href ? new URL(decodeEntities(href), url) : undefined;
		const year = article[1].match(/\bcategory-ndss-?(\d{4})\b/i)?.[1]
			|| pdf?.pathname.match(/\/(\d{4})-[^/]+\.pdf$/i)?.[1] || "";
		const pdfUrl = pdf?.protocol === "https:" && !pdf.username && !pdf.password ? pdf.href : "";
		return { title, author, journal: "NDSS", venue: "NDSS", year, pubDate: year, url, pdfUrl };
	}
}
