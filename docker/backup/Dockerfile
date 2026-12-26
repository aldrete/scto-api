FROM mysql:8.4
# mysql:8.4 client supports caching_sha2_password; Alpine's mysql-client (MariaDB) does not.
# Official aws-cli v2 installed from AWS (the Oracle-repo awscli2 silently no-ops against
# unreachable endpoints; COPY --from amazon/aws-cli produced empty binaries under containerd).
RUN microdnf install -y --nodocs gzip curl ca-certificates unzip && microdnf clean all
RUN curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-x86_64-2.22.35.zip" -o /tmp/awscliv2.zip \
    && unzip -q /tmp/awscliv2.zip -d /tmp/aws-install \
    && /tmp/aws-install/aws/install --update \
    && rm -rf /tmp/aws-install /tmp/awscliv2.zip /usr/local/aws-cli/v2/*/dist/_awscli_none* 2>/dev/null || true
COPY backup-primary.sh /usr/local/bin/backup-primary.sh
COPY backup-secondary.sh /usr/local/bin/backup-secondary.sh
COPY entrypoint.sh /usr/local/bin/backup-entrypoint.sh
RUN sed -i 's/\r$//' /usr/local/bin/backup-primary.sh /usr/local/bin/backup-secondary.sh /usr/local/bin/backup-entrypoint.sh \
    && chmod +x /usr/local/bin/backup-primary.sh /usr/local/bin/backup-secondary.sh /usr/local/bin/backup-entrypoint.sh
ENTRYPOINT ["/usr/local/bin/backup-entrypoint.sh"]
