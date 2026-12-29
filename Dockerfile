# BuildKit mounts keep dependencies and source out of the production image.
FROM node:22-alpine AS web
RUN --mount=type=bind,source=frontend,target=/src \
    --mount=type=cache,target=/root/.npm \
    cp -R /src /web && cd /web && npm ci --prefer-offline --no-audit --no-fund && npm run build

FROM maven:3.9-eclipse-temurin-21-alpine AS build
RUN --mount=type=bind,source=backend,target=/src \
    --mount=type=bind,from=web,source=/web/dist,target=/ui \
    --mount=type=cache,target=/root/.m2/repository \
    cp -R /src /app && cd /app && cp -R /ui src/main/resources/static && mvn -B -ntp clean package

FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
COPY --from=build /app/target/lenssync-backend.jar /app/lenssync.jar
ENV SPRING_PROFILES_ACTIVE=prod
USER 10001:10001
EXPOSE 10000
ENV PORT=10000
ENTRYPOINT ["java","-Xms32m","-Xmx224m","-XX:MaxDirectMemorySize=48m","-XX:ReservedCodeCacheSize=48m","-XX:+UseSerialGC","-XX:ActiveProcessorCount=2","-Xss512k","-XX:+ExitOnOutOfMemoryError","-jar","/app/lenssync.jar"]
