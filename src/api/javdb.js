const apiUrl = "https://jdforrepam.com/api";
const authAppFields = {
    app_channel: "official",
    app_version: "1.9.28",
    app_version_number: "10928",
    platform: "android",
    system_version: "13",
    device_model: "Pixel 6",
    device_name: "Pixel",
};

function buildSignature() {
    const curr = Math.floor(Date.now() / 1e3), stored_sign = localStorage.getItem("jhs_jdsignature");
    if (stored_sign) {
        const parts = stored_sign.split(".");
        if (3 === parts.length) {
            if (curr - parseInt(parts[0]) <= 300) return stored_sign;
        }
    }
    const sign = `${curr}.lpw6vgqzsp.${md5(`${curr}71cf27bb3c0bcdf207b64abecddc970098c7421ee7203b9cdae54478478a199e7d5a6e1a57691123c1a931c057842fb73ba3b3c83bcd69c17ccf174081e3d8aa`)}`;
    localStorage.setItem("jhs_jdsignature", sign);
    return sign;
}

function authHeaders() {
    return {
        "user-agent": "Dart/3.4 (dart:io)",
        "accept-language": "zh-TW",
        jdsignature: buildSignature(),
    };
}

function authData(response, fallback) {
    const success = response?.success;
    if (success === 1 || success === true || success === "1" || success === "true") {
        return response.data;
    }
    throw new Error(response?.message || fallback);
}

function isJavDbAuthError(response) {
    return ["JWTVerificationError", "Unauthorized", "LoginRequired", "TokenInvalid", "TokenExpired"].includes(response?.action);
}

const javDbApi = {
    getReviews: async (movieId, pageNum = 1, pageSize = 20) => {
        let url = `${apiUrl}/v1/movies/${movieId}/reviews`, headers = {
            jdSignature: await buildSignature()
        };
        return (await gmHttp.get(url, {
            page: pageNum,
            sort_by: "hotly",
            limit: pageSize
        }, headers)).data.reviews;
    },
    searchMovie: async keyword => {
        let url = `${apiUrl}/v2/search`, headers = {
            "user-agent": "Dart/3.5 (dart:io)",
            "accept-language": "zh-TW",
            host: "jdforrepam.com",
            jdsignature: await buildSignature()
        }, params = {
            q: keyword,
            page: 1,
            type: "movie",
            limit: 1,
            movie_type: "all",
            from_recent: "false",
            movie_filter_by: "all",
            movie_sort_by: "relevance"
        };
        return (await gmHttp.get(url, params, headers)).data.movies;
    },
    getMovieDetail: async movieId => {
        let url = `${apiUrl}/v4/movies/${movieId}`, headers = {
            jdSignature: await buildSignature()
        };
        const res = await gmHttp.get(url, null, headers);
        if (!res.data) {
            show.error("获取视频详情失败: " + res.message);
            throw new Error(res.message);
        }
        const movie = res.data.movie, preview_images = movie.preview_images, imgList = [];
        preview_images.forEach((item => {
            imgList.push(item.large_url.replace("https://tp.spfcas.com/rhe951l4q", "https://c0.jdbstatic.com"));

        }));
        return {
            movieId: movie.id,
            actors: movie.actors,
            duration: movie.duration,
            title: movie.origin_title,
            carNum: movie.number,
            score: movie.score,
            releaseDate: movie.release_date,
            watchedCount: movie.watched_count,
            imgList: imgList
        };
    },
    related: async (movieId, page = 1, limit = 20) => {
        let url = `${apiUrl}/v1/lists/related?movie_id=${movieId}&page=${page}&limit=${limit}`, headers = {
            jdSignature: await buildSignature()
        };
        const res = await gmHttp.get(url, null, headers), dataList = [];
        res.data.lists.forEach((item => {
            dataList.push({
                relatedId: item.id,
                name: item.name,
                movieCount: item.movies_count,
                collectionCount: item.collections_count,
                viewCount: item.views_count,
                createTime: utils.formatDate(item.created_at)
            });
        }));
        return dataList;
    },
    getMagnets: async movieId => {
        let url = `${apiUrl}/v1/movies/${movieId}/magnets`, headers = {
            jdSignature: await buildSignature()
        };
        return (await gmHttp.get(url, null, headers)).data.magnets;
    },
    playback: async (period = "daily", filter_by = "high_score") => {
        let url = `${apiUrl}/v1/rankings/playback?period=${period}&filter_by=${filter_by}`, headers = {
            "user-agent": "Dart/3.5 (dart:io)",
            "accept-language": "zh-TW",
            host: "jdforrepam.com",
            authorization: "Bearer " + localStorage.getItem("jhs_appAuthorization"),
            jdsignature: await buildSignature()
        };
        return await gmHttp.get(url, null, headers);
    },
    fetchLoginCaptcha: async () => {
        const startedAt = Date.now();
        let deviceId = localStorage.getItem("jhs_appDeviceId");
        if (!deviceId) {
            deviceId = crypto.randomUUID();
            localStorage.setItem("jhs_appDeviceId", deviceId);
        }
        const form = new URLSearchParams({ ...authAppFields, device_uuid: deviceId });
        const response = await gmHttp.postFormOnce(`${apiUrl}/v1/auth/captcha`, form.toString(), {
            ...authHeaders(),
            "Content-Type": "application/x-www-form-urlencoded",
        });
        const data = authData(response, "获取验证码失败");
        const expiresIn = Number(data?.expires_in);
        if (data?.captcha_type !== "image" || typeof data.captcha_key !== "string" || !data.captcha_key
            || typeof data.image !== "string" || !data.image || !Number.isFinite(expiresIn) || expiresIn <= 0) {
            throw new Error("验证码响应无效");
        }
        return { key: data.captcha_key, image: data.image, expiresAt: startedAt + expiresIn * 1000, deviceId };
    },
    login: async (username, password, challenge, captcha) => {
        const form = new FormData();
        const fields = {
            ...authAppFields,
            app_version: "official",
            app_version_number: "1.9.43",
            device_uuid: challenge.deviceId,
            username,
            password,
            captcha_key: challenge.key,
            captcha,
        };
        for (const [key, value] of Object.entries(fields)) form.set(key, value);
        const response = await gmHttp.postFormOnce(`${apiUrl}/v1/sessions`, form, authHeaders());
        const data = authData(response, "登录失败");
        const token = [data?.token, data?.access_token].find(value => typeof value === "string" && value.trim());
        if (!token) throw new Error("登录响应未返回凭据");
        return token.trim();
    },
    top250: async (type = "all", type_value = "", page = 1, limit = 40) => {
        let url = `${apiUrl}/v1/movies/top?start_rank=1&type=${type}&type_value=${type_value}&ignore_watched=false&page=${page}&limit=${limit}`, headers = {
            "user-agent": "Dart/3.5 (dart:io)",
            "accept-language": "zh-TW",
            host: "jdforrepam.com",
            authorization: "Bearer " + localStorage.getItem("jhs_appAuthorization"),
            jdsignature: await buildSignature()
        };
        return await gmHttp.get(url, null, headers);
    },
    buildSignature: buildSignature,
    markDataListHtml: movies => {
        let moviesHtml = "";
        movies.forEach((movie => {
            const coverUrl = movie.cover_url.replace(/^https:\/\/[^/?#]+\/rhe951l4q(?=\/)/, "https://c0.jdbstatic.com");
            moviesHtml += `\n            <div class="item" id="${movie.id}">\n                <a href="/v/${movie.id}" class="box" title="${movie.origin_title}">\n                    <div class="cover ">\n                        <img loading="lazy" src="${coverUrl}" alt="">\n                    </div>\n                    <div class="video-title"><strong>${movie.number}</strong> ${movie.origin_title}</div>\n                    <div class="score" id="score_${movie.id}">\n                    </div>\n                    <div class="meta">\n                        ${movie.release_date}\n                    </div>\n                    <div class="tags has-addons">\n                       ${movie.has_cnsub ? '<span class="tag is-warning">含中字磁鏈</span>' : movie.magnets_count > 0 ? '<span class="tag is-success">含磁鏈</span>' : '<span class="tag is-info">无磁鏈</span>'}\n                       ${movie.new_magnets ? '<span class="tag is-info">今日新種</span>' : ""}\n                    </div>\n                </a>\n            </div>\n        `;
        }));
        return moviesHtml;
    }
};

export { javDbApi, buildSignature, apiUrl, isJavDbAuthError };
