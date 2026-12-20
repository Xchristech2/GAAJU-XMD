const axios = require('axios');

const SEARCH_API = 'https://api-abztech.apps.mistral.run/search/yts2';
const DOWNLOAD_API = 'https://api.eliteprotech.site/download/ytmp3';

async function playCommand(sock, chatId, message) {
    try {
        const text =
            message.message?.conversation ||
            message.message?.extendedTextMessage?.text ||
            message.message?.imageMessage?.caption ||
            message.message?.videoMessage?.caption ||
            '';

        const searchQuery = text.trim().split(/\s+/).slice(1).join(' ').trim();

        if (!searchQuery) {
            return await sock.sendMessage(chatId, {
                text: '*What song do you want to download?*'
            });
        }

        const isYoutubeUrl = /^(https?:\/\/)?(www\.|m\.)?(youtube\.com|youtu\.be)\/.+/i.test(searchQuery);

        let urlYt;
        let videoTitle = 'audio';

        if (isYoutubeUrl) {
            urlYt = searchQuery;
        } else {
            const searchRes = await axios.get(SEARCH_API, {
                params: {
                    search: searchQuery
                },
                timeout: 30000
            });

            const results = searchRes.data?.data?.results;

            if (!searchRes.data?.status || !Array.isArray(results) || results.length === 0) {
                return await sock.sendMessage(chatId, {
                    text: '*No songs found!*'
                });
            }

            const video = results[0];

            if (!video?.url) {
                return await sock.sendMessage(chatId, {
                    text: '*Could not retrieve the YouTube video URL.*'
                });
            }

            urlYt = video.url;
            videoTitle = video.title || 'audio';
        }

        await sock.sendMessage(chatId, {
            text: '*Please wait, your download is in progress...*'
        });

        const response = await axios.get(DOWNLOAD_API, {
            params: {
                url: urlYt
            },
            timeout: 60000
        });

        const data = response.data;

        const audioUrl = data?.download?.downloadUrl;
        const title = data?.download?.title || videoTitle;

        if (!data?.status || !audioUrl) {
            console.error('Download API response:', data);

            return await sock.sendMessage(chatId, {
                text: '*Failed to fetch audio. Please try again later.*'
            });
        }

        const audioResponse = await axios.get(audioUrl, {
            responseType: 'arraybuffer',
            timeout: 120000,
            maxContentLength: 50 * 1024 * 1024,
            maxBodyLength: 50 * 1024 * 1024
        });

        const audioBuffer = Buffer.from(audioResponse.data);

        if (!audioBuffer.length) {
            throw new Error('Downloaded audio is empty');
        }

        const fileName = title
            .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 100) || 'audio';

        await sock.sendMessage(chatId, {
            audio: audioBuffer,
            mimetype: 'audio/mpeg',
            fileName: `${fileName}.mp3`
        }, {
            quoted: message
        });

    } catch (error) {
        console.error('Error in play command:', error.response?.data || error.message);

        let errorMsg = '*Download failed. Please try again later.*';

        if (error.code === 'ECONNABORTED') {
            errorMsg = '*Request timed out. Please try again.*';
        } else if (
            error.message?.includes('maxContentLength') ||
            error.message?.includes('maxBodyLength')
        ) {
            errorMsg = '*Audio file is too large to download.*';
        } else if (error.response?.status === 404) {
            errorMsg = '*Download endpoint or audio was not found.*';
        } else if (error.response?.status >= 500) {
            errorMsg = '*The download server is currently unavailable. Try again later.*';
        }

        await sock.sendMessage(chatId, {
            text: errorMsg
        });
    }
}

module.exports = playCommand;
